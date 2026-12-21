import * as THREE from 'three';

export type AutoRigPartGroup =
  | 'turrets'
  | 'barrels'
  | 'rotors'
  | 'wheels'
  | 'gear'
  | 'hatches';

export interface AutoRigPartRef {
  node: THREE.Object3D;
  name: string;
  origPos: THREE.Vector3;
  origRot: THREE.Euler;
  origVisible: boolean;
  pivotCenter: THREE.Vector3;
  axisHint: 'y' | 'x' | 'z';
}

export interface AutoRigMap {
  turrets: AutoRigPartRef[];
  barrels: AutoRigPartRef[];
  rotors: AutoRigPartRef[];
  wheels: AutoRigPartRef[];
  gear: AutoRigPartRef[];
  hatches: AutoRigPartRef[];
}

const AUTO_RIG_PATTERNS: Record<AutoRigPartGroup, RegExp> = {
  turrets: /turret|head_gun|swivel|yaw/i,
  barrels: /barrel|cannon|muzzle|gun_tube/i,
  rotors: /rotor|prop|propeller|blade|fan/i,
  wheels: /wheel|tire|tyre|bogie/i,
  gear: /landing_gear|gear|wheel0|wheel1|wheel2/i,
  hatches: /hatch|door|ramp|flap/i,
};

const ALL_GROUPS: AutoRigPartGroup[] = [
  'turrets',
  'barrels',
  'rotors',
  'wheels',
  'gear',
  'hatches',
];

const loggedAssetKeys = new Set<string>();

function hasAncestorInSet(node: THREE.Object3D, set: Set<THREE.Object3D>): boolean {
  let cur = node.parent;
  while (cur) {
    if (set.has(cur)) return true;
    cur = cur.parent;
  }
  return false;
}

function computeLocalPivotAndSize(node: THREE.Object3D): {
  pivotCenter: THREE.Vector3;
  size: THREE.Vector3;
} {
  const pivotCenter = node.position.clone();
  const size = new THREE.Vector3();
  const box = new THREE.Box3().setFromObject(node);
  if (!box.isEmpty()) {
    box.getSize(size);
    const worldCenter = box.getCenter(new THREE.Vector3());
    if (node.parent) {
      node.parent.worldToLocal(worldCenter);
    }
    pivotCenter.copy(worldCenter);
  }
  return { pivotCenter, size };
}

function inferRotorAxis(name: string, size: THREE.Vector3): 'y' | 'x' | 'z' {
  if (/main|top|heli/i.test(name)) return 'y';
  if (/tail|rear/i.test(name)) return 'z';
  const sx = size.x;
  const sy = size.y;
  const sz = size.z;
  if (Math.max(sx, sy, sz) > 1e-4) {
    if (Math.min(sx, sz) > sy * 1.4) return 'y';
    if (Math.min(sx, sy) > sz * 1.4) return 'z';
    if (Math.min(sy, sz) > sx * 1.4) return 'x';
  }
  return 'x';
}

function shortAssetLabel(assetKey: string): string {
  const base = assetKey.split('/').pop() ?? assetKey;
  return base.replace(/\.glb$/i, '');
}

/**
 * Traverse a loaded GLB hierarchy once and bind movable sub-meshes by node name.
 * Stores the resulting map on `root.userData.autoRig` along with rest pose transforms.
 */
export function bindAutoRig(root: THREE.Object3D): AutoRigMap {
  root.updateMatrixWorld(true);

  const rig: AutoRigMap = {
    turrets: [],
    barrels: [],
    rotors: [],
    wheels: [],
    gear: [],
    hatches: [],
  };

  const seenByGroup: Record<AutoRigPartGroup, Set<THREE.Object3D>> = {
    turrets: new Set(),
    barrels: new Set(),
    rotors: new Set(),
    wheels: new Set(),
    gear: new Set(),
    hatches: new Set(),
  };

  root.traverse((node) => {
    if (node === root) return;
    if (
      node.userData?.isCelInkEdge ||
      node.userData?.excludeFromBounds ||
      node.userData?.isEmbeddedFlash
    ) {
      return;
    }
    if ((node as THREE.LineSegments).isLineSegments) return;
    const name = node.name || '';
    if (!name || name === 'muzzle_anchor') return;

    let cachedGeom: { pivotCenter: THREE.Vector3; size: THREE.Vector3 } | null = null;

    for (let g = 0; g < ALL_GROUPS.length; g++) {
      const group = ALL_GROUPS[g];
      if (!AUTO_RIG_PATTERNS[group].test(name)) continue;
      // Avoid double-animating nested child nodes that share the parent's group regex
      if (hasAncestorInSet(node, seenByGroup[group])) continue;

      if (!cachedGeom) {
        cachedGeom = computeLocalPivotAndSize(node);
      }
      const axisHint = group === 'rotors' ? inferRotorAxis(name, cachedGeom.size) : 'y';

      rig[group].push({
        node,
        name,
        origPos: node.position.clone(),
        origRot: node.rotation.clone(),
        origVisible: node.visible,
        pivotCenter: cachedGeom.pivotCenter.clone(),
        axisHint,
      });
      seenByGroup[group].add(node);
    }
  });

  root.userData.autoRig = rig;
  return rig;
}

export function hasAnyAutoRigParts(rig: AutoRigMap | undefined | null): boolean {
  if (!rig) return false;
  return (
    rig.turrets.length > 0 ||
    rig.barrels.length > 0 ||
    rig.rotors.length > 0 ||
    rig.wheels.length > 0 ||
    rig.gear.length > 0 ||
    rig.hatches.length > 0
  );
}

/** Log a single compact `console.debug` summary per unique asset key. */
export function logAutoRigOnce(assetKey: string, rig: AutoRigMap): void {
  if (!assetKey || loggedAssetKeys.has(assetKey)) return;
  loggedAssetKeys.add(assetKey);

  const label = shortAssetLabel(assetKey);
  const parts: string[] = [];
  for (let i = 0; i < ALL_GROUPS.length; i++) {
    const g = ALL_GROUPS[i];
    if (rig[g].length > 0) {
      parts.push(`${g}=${rig[g].length}`);
    }
  }
  if (parts.length === 0) {
    console.debug(`[autoRig] ${label}: none (fused 1-mesh)`);
  } else {
    console.debug(`[autoRig] ${label}: ${parts.join(', ')}`);
  }
}
