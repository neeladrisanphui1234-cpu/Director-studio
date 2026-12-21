import * as THREE from 'three';

/**
 * Reusable Exploded-View & Zack D. Films-style Cutaway Helper.
 * Works on any multi-part THREE.Group or loaded Sketchfab `.glb`.
 * Pure f(t) deterministic (zero Math.random()), never mutates shared original materials.
 */

export interface ExplodedViewOptions {
  spread?: number;
  highlightPartName?: string;
  dimOpacity?: number;
}

interface ExplodedMeshRef {
  mesh: THREE.Mesh;
  origMaterial: THREE.Material | THREE.Material[];
  cloneMat: THREE.Material | THREE.Material[] | null;
  partName: string;
}

interface ExplodedPartRecord {
  object: THREE.Object3D;
  name: string;
  restPos: THREE.Vector3;
  dir: THREE.Vector3;
  meshes: ExplodedMeshRef[];
}

export interface ExplodedViewHandle {
  readonly root: THREE.Object3D;
  readonly center: THREE.Vector3;
  readonly parts: readonly ExplodedPartRecord[];
  readonly maxDim: number;
  lastAmount: number;
  lastHighlight: string;
}

function isSkippableChild(obj: THREE.Object3D): boolean {
  if (obj.userData?.isCelInkEdge || obj.userData?.isFlagDecal || obj.userData?.excludeFromBounds) {
    return true;
  }
  if (obj.name === 'universal_flag_decals' || obj.name === 'gradient_sky_dome') {
    return true;
  }
  return false;
}

function isTopOrHatchName(name: string): boolean {
  return /turret|hatch|roof|top|canopy|cupola|radar|dish|antenna|mast|rotor|wing|missile|tube|cap|lid/i.test(
    name,
  );
}

/**
 * Descend past single-child GLB wrappers (e.g. glb_hero_wrapper -> Scene -> nodes)
 * so loaded Sketchfab models explode cleanly into individual sub-meshes.
 */
function findExplodableParent(root: THREE.Object3D): THREE.Object3D {
  let cursor = root;
  for (let depth = 0; depth < 4; depth++) {
    const eligible = cursor.children.filter((c) => !isSkippableChild(c));
    if (eligible.length >= 2) return cursor;
    if (eligible.length === 1 && eligible[0].children.length > 0 && !(eligible[0] as THREE.Mesh).isMesh) {
      cursor = eligible[0];
      continue;
    }
    break;
  }
  return cursor;
}

function cloneMaterialWithOverride(
  orig: THREE.Material | THREE.Material[],
): THREE.Material | THREE.Material[] {
  return Array.isArray(orig) ? orig.map((m) => m.clone()) : orig.clone();
}

function applyMatStyle(
  matOrArr: THREE.Material | THREE.Material[],
  mode: 'highlight' | 'dim',
  dimOpacity: number,
): void {
  const list = Array.isArray(matOrArr) ? matOrArr : [matOrArr];
  for (const m of list) {
    if (mode === 'highlight') {
      if ('transparent' in m) (m as THREE.MeshStandardMaterial).transparent = false;
      if ('opacity' in m) (m as THREE.MeshStandardMaterial).opacity = 1;
      if ('depthWrite' in m) (m as THREE.MeshStandardMaterial).depthWrite = true;
      if ('emissive' in m && (m as THREE.MeshToonMaterial).emissive) {
        (m as THREE.MeshToonMaterial).emissive.setHex(0xff9f43);
        (m as THREE.MeshToonMaterial).emissiveIntensity = 0.45;
      } else if ('color' in m && (m as THREE.MeshBasicMaterial).color) {
        (m as THREE.MeshBasicMaterial).color.offsetHSL(0, 0.08, 0.08);
      }
      m.needsUpdate = true;
    } else {
      if ('transparent' in m) (m as THREE.MeshStandardMaterial).transparent = true;
      if ('opacity' in m) (m as THREE.MeshStandardMaterial).opacity = dimOpacity;
      if ('depthWrite' in m) (m as THREE.MeshStandardMaterial).depthWrite = false;
      if ('emissive' in m && (m as THREE.MeshToonMaterial).emissive) {
        (m as THREE.MeshToonMaterial).emissive.setHex(0x000000);
        (m as THREE.MeshToonMaterial).emissiveIntensity = 0;
      }
      m.needsUpdate = true;
    }
  }
}

function disposeMatOrArr(matOrArr: THREE.Material | THREE.Material[] | null): void {
  if (!matOrArr) return;
  if (Array.isArray(matOrArr)) {
    for (const m of matOrArr) m.dispose();
  } else {
    matOrArr.dispose();
  }
}

/**
 * Snapshot rest positions, outward unit vectors (upward bias for top/turret/hatch parts),
 * and original material references for any THREE.Group or loaded `.glb`.
 */
export function prepareExplodedView(root: THREE.Object3D): ExplodedViewHandle {
  const container = findExplodableParent(root);
  container.updateMatrixWorld(true);

  const overallBox = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  const eligible = container.children.filter((c) => !isSkippableChild(c));

  for (const child of eligible) {
    tmpBox.setFromObject(child);
    if (!tmpBox.isEmpty()) overallBox.union(tmpBox);
  }

  const worldCenter = overallBox.isEmpty()
    ? new THREE.Vector3(0, 0.5, 0)
    : overallBox.getCenter(new THREE.Vector3());
  const overallSize = overallBox.isEmpty()
    ? new THREE.Vector3(2, 2, 2)
    : overallBox.getSize(new THREE.Vector3());
  const maxDim = Math.max(overallSize.x, overallSize.y, overallSize.z, 0.5);

  const invParent = new THREE.Matrix4().copy(container.matrixWorld).invert();
  const localCenter = worldCenter.clone().applyMatrix4(invParent);

  const parts: ExplodedPartRecord[] = [];
  const childWorldCenter = new THREE.Vector3();
  const childLocalCenter = new THREE.Vector3();

  for (let i = 0; i < eligible.length; i++) {
    const obj = eligible[i];
    const partBox = new THREE.Box3().setFromObject(obj);
    if (!partBox.isEmpty()) {
      partBox.getCenter(childWorldCenter);
      childLocalCenter.copy(childWorldCenter).applyMatrix4(invParent);
    } else {
      childLocalCenter.copy(obj.position);
    }

    const dir = childLocalCenter.clone().sub(localCenter);
    if (dir.lengthSq() < 1e-4) {
      // Deterministic radial fallback if a part sits dead-center on C
      const ang = (i / Math.max(1, eligible.length)) * Math.PI * 2;
      dir.set(Math.cos(ang) * 0.65, 0.55, Math.sin(ang) * 0.65);
    } else {
      dir.normalize();
    }

    // Slight upward bias for top/turret/hatch/canopy parts for crisp cutaway stacking
    const label = obj.name || `part_${i}`;
    if (childLocalCenter.y >= localCenter.y + overallSize.y * 0.12 || isTopOrHatchName(label)) {
      dir.y += 0.42;
      dir.normalize();
    }

    const meshes: ExplodedMeshRef[] = [];
    obj.traverse((desc) => {
      const m = desc as THREE.Mesh;
      if (!m.isMesh || !m.material || isSkippableChild(m)) return;
      meshes.push({
        mesh: m,
        origMaterial: m.material,
        cloneMat: null,
        partName: (desc.name || label).toLowerCase(),
      });
    });

    parts.push({
      object: obj,
      name: label,
      restPos: obj.position.clone(),
      dir,
      meshes,
    });
  }

  return {
    root,
    center: localCenter,
    parts,
    maxDim,
    lastAmount: 0,
    lastHighlight: '',
  };
}

/**
 * Offset parts smoothly along outward vectors (`restPos + dir * amount * spread`).
 * Optional `highlightPartName` glows matching parts and dims other shells to `dimOpacity`.
 */
export function applyExplodedView(
  handle: ExplodedViewHandle,
  amount: number,
  options: ExplodedViewOptions = {},
): void {
  const amt = Math.max(0, Math.min(1, Number.isFinite(amount) ? amount : 0));
  const spread = options.spread ?? Math.max(0.85, handle.maxDim * 0.48);
  const highlight = (options.highlightPartName ?? '').trim().toLowerCase();
  const dimOpacity = Math.max(0.05, Math.min(1, options.dimOpacity ?? 0.24));

  handle.lastAmount = amt;
  handle.lastHighlight = highlight;

  for (let i = 0; i < handle.parts.length; i++) {
    const part = handle.parts[i];
    const dist = amt * spread;
    part.object.position.set(
      part.restPos.x + part.dir.x * dist,
      part.restPos.y + part.dir.y * dist,
      part.restPos.z + part.dir.z * dist,
    );

    if (!highlight) {
      // Restore original material references cleanly without mutating them
      for (const mr of part.meshes) {
        if (mr.mesh.material !== mr.origMaterial) {
          mr.mesh.material = mr.origMaterial;
        }
      }
      continue;
    }

    const partMatches = part.name.toLowerCase().includes(highlight);
    for (const mr of part.meshes) {
      const matched = partMatches || mr.partName.includes(highlight);
      if (!mr.cloneMat) {
        mr.cloneMat = cloneMaterialWithOverride(mr.origMaterial);
      }
      applyMatStyle(mr.cloneMat, matched ? 'highlight' : 'dim', dimOpacity);
      mr.mesh.material = mr.cloneMat;
    }
  }
}

/** Restore rest poses and original materials, disposing only override clones. */
export function disposeExplodedView(handle: ExplodedViewHandle): void {
  for (const part of handle.parts) {
    part.object.position.copy(part.restPos);
    for (const mr of part.meshes) {
      mr.mesh.material = mr.origMaterial;
      disposeMatOrArr(mr.cloneMat);
      mr.cloneMat = null;
    }
  }
}
