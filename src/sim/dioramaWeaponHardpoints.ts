import * as THREE from 'three';
import {
  detHash01,
  evalBounceBallistic,
  type Vec3,
} from './dioramaCollisionAndPhysics';
import { addCelMesh, makeInkMat, makeToonMat } from './dioramaPolishKit';

/**
 * Compute & Iron — Weapon Hardpoint Registry, Named Detachable Parts &
 * Directional Class-Specific Destruction Physics
 *
 * Pure f(t) deterministic module (zero Math.random()).
 * Guarantees:
 *  - SAM / TEL launches UPWARD out of raised rear canister tubes with rear backblast plume
 *  - Tanks / SPG / Artillery fire from exact barrel tip (+X forward)
 *  - IFV / Infantry fire from autocannon / rifle muzzle tip
 *  - Aircraft fire from underwing pylons / weapon bays
 *  - Directional damage detaches/displaces real named sub-assemblies:
 *      `hull`, `turret`, `barrel`, `leftTrack`, `rightTrack`, `canisterPod`, `wingLeft`, `wingRight`
 */

export type UnitCombatClass =
  | 'sam_tel'
  | 'artillery'
  | 'tank'
  | 'ifv'
  | 'infantry'
  | 'aircraft'
  | 'structure';

export interface LiveWeaponAnchors {
  combatClass: UnitCombatClass;
  muzzleAnchor?: THREE.Object3D;
  launchTubeAnchors?: THREE.Object3D[];
  backblastAnchors?: THREE.Object3D[];
  launchDirLocal?: Vec3;
}

export interface WeaponHardpointSpec {
  combatClass: UnitCombatClass;
  muzzleLocal: Vec3;
  launchTubeLocals: Vec3[];
  backblastLocals: Vec3[];
  launchDirLocal: Vec3;
}

export function resolveCombatClass(catalogId: string): UnitCombatClass {
  const id = catalogId.toLowerCase();
  if (
    id.includes('s400') ||
    id.includes('patriot') ||
    id.includes('coastal_ashm') ||
    id.includes('torpedo')
  ) {
    return 'sam_tel';
  }
  if (
    id.includes('howitzer') ||
    id.includes('flak_88') ||
    id.includes('mortar') ||
    id.includes('railgun') ||
    id.includes('artillery')
  ) {
    return 'artillery';
  }
  if (
    id.includes('biplane') ||
    id.includes('fighter') ||
    id.includes('dropship') ||
    id.includes('uav') ||
    id.includes('aerostat')
  ) {
    return 'aircraft';
  }
  if (
    id.includes('sherman') ||
    id.includes('rhomboid') ||
    id.includes('mark_v') ||
    id.includes('hover_tank') ||
    id.includes('walker')
  ) {
    return 'tank';
  }
  if (
    id.includes('halftrack') ||
    id.includes('pantsir') ||
    id.includes('recovery') ||
    id.includes('ugv') ||
    id.includes('ifv') ||
    id.includes('apc') ||
    id.includes('spider_drone') ||
    id.includes('bowser')
  ) {
    return 'ifv';
  }
  if (
    id.includes('infantry') ||
    id.includes('soldier') ||
    id.includes('tobruk') ||
    id.includes('sentry')
  ) {
    return 'infantry';
  }
  return 'structure';
}

export function resolveWeaponHardpoints(catalogId: string): WeaponHardpointSpec {
  const cls = resolveCombatClass(catalogId);
  switch (cls) {
    case 'sam_tel':
      return {
        combatClass: cls,
        muzzleLocal: { x: -0.65, y: 4.55, z: 0 },
        launchTubeLocals: [
          { x: -0.65, y: 4.55, z: 0.42 },
          { x: -0.65, y: 4.55, z: -0.42 },
        ],
        backblastLocals: [
          { x: -2.15, y: 0.95, z: 0.42 },
          { x: -2.15, y: 0.95, z: -0.42 },
        ],
        launchDirLocal: { x: 0.28, y: 0.96, z: 0 },
      };
    case 'artillery':
      return {
        combatClass: cls,
        muzzleLocal: { x: 2.35, y: 1.55, z: 0 },
        launchTubeLocals: [{ x: 2.35, y: 1.55, z: 0 }],
        backblastLocals: [{ x: -0.65, y: 0.85, z: 0 }],
        launchDirLocal: { x: 0.84, y: 0.54, z: 0 },
      };
    case 'tank':
      return {
        combatClass: cls,
        muzzleLocal: { x: 2.86, y: 1.56, z: 0 },
        launchTubeLocals: [{ x: 2.86, y: 1.56, z: 0 }],
        backblastLocals: [],
        launchDirLocal: { x: 0.98, y: 0.16, z: 0 },
      };
    case 'ifv':
      return {
        combatClass: cls,
        muzzleLocal: { x: 1.92, y: 1.58, z: 0 },
        launchTubeLocals: [
          { x: 1.92, y: 1.58, z: 0.42 },
          { x: 1.92, y: 1.58, z: -0.42 },
        ],
        backblastLocals: [],
        launchDirLocal: { x: 0.97, y: 0.2, z: 0 },
      };
    case 'infantry':
      return {
        combatClass: cls,
        muzzleLocal: { x: 0.82, y: 1.05, z: 0 },
        launchTubeLocals: [{ x: 0.82, y: 1.05, z: 0 }],
        backblastLocals: [],
        launchDirLocal: { x: 0.99, y: 0.08, z: 0 },
      };
    case 'aircraft':
      return {
        combatClass: cls,
        muzzleLocal: { x: 0.42, y: 0.72, z: 1.15 },
        launchTubeLocals: [
          { x: 0.42, y: 0.72, z: 1.15 },
          { x: 0.42, y: 0.72, z: -1.15 },
        ],
        backblastLocals: [
          { x: -0.65, y: 0.72, z: 1.15 },
          { x: -0.65, y: 0.72, z: -1.15 },
        ],
        launchDirLocal: { x: 0.96, y: -0.22, z: 0 },
      };
    case 'structure':
      return {
        combatClass: cls,
        muzzleLocal: { x: 1.4, y: 1.25, z: 0 },
        launchTubeLocals: [{ x: 1.4, y: 1.25, z: 0 }],
        backblastLocals: [],
        launchDirLocal: { x: 1, y: 0.1, z: 0 },
      };
  }
}

export const MUZZLE_ANCHOR_NAME = 'muzzle_anchor';

const _BARREL_NAME_RE = /barrel|gun|cannon|tube|canister|pod|launcher|rifle|muzzle|pylon|howitzer|railgun|mortar/i;

function isBoundsIgnored(obj: THREE.Object3D): boolean {
  return Boolean(
    obj.userData?.excludeFromBounds ||
      obj.userData?.isCelInkEdge ||
      obj.userData?.isFlagDecal ||
      obj.name === 'barrel_fx_rig' ||
      obj.name === 'universal_flag_decals',
  );
}

/**
 * Derive a deterministic muzzle tip position in `root` local space from a barrel/tube
 * mesh's Box3 forward extreme (+X). Falls back to the full model Box3 forward-upper extreme
 * — NEVER returns `(0, 0, 0)` unit center.
 */
function computeBarrelBox3MuzzleLocal(
  root: THREE.Object3D,
): { parent: THREE.Object3D; localPos: THREE.Vector3; rootLocalTip: THREE.Vector3 } {
  root.updateWorldMatrix(true, true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const barrelCandidates: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj === root || isBoundsIgnored(obj)) return;
    if (_BARREL_NAME_RE.test(obj.name)) {
      barrelCandidates.push(obj);
    }
  });

  const measureInRootSpace = (target: THREE.Object3D): THREE.Box3 => {
    const out = new THREE.Box3();
    const corner = new THREE.Vector3();
    target.traverse((node) => {
      if (isBoundsIgnored(node)) return;
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox;
      if (!bb || bb.isEmpty()) return;
      const mat = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld);
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          for (let iz = 0; iz < 2; iz++) {
            corner
              .set(
                ix ? bb.max.x : bb.min.x,
                iy ? bb.max.y : bb.min.y,
                iz ? bb.max.z : bb.min.z,
              )
              .applyMatrix4(mat);
            out.expandByPoint(corner);
          }
        }
      }
    });
    return out;
  };

  let chosenParent: THREE.Object3D = root;
  let bestBox = new THREE.Box3();
  let bestMaxX = -Infinity;

  for (const cand of barrelCandidates) {
    const bb = measureInRootSpace(cand);
    if (bb.isEmpty()) continue;
    if (bb.max.x > bestMaxX) {
      bestMaxX = bb.max.x;
      bestBox = bb;
      chosenParent = cand;
    }
  }

  if (bestBox.isEmpty()) {
    bestBox = measureInRootSpace(root);
    chosenParent = root;
  }

  const rootLocalTip = new THREE.Vector3();
  if (bestBox.isEmpty()) {
    rootLocalTip.set(1.2, 1.1, 0);
  } else {
    const sz = bestBox.getSize(new THREE.Vector3());
    rootLocalTip.set(
      bestBox.max.x + 0.04,
      chosenParent === root
        ? bestBox.min.y + sz.y * 0.65
        : (bestBox.min.y + bestBox.max.y) * 0.5,
      (bestBox.min.z + bestBox.max.z) * 0.5,
    );
  }

  const worldTip = rootLocalTip.clone().applyMatrix4(root.matrixWorld);
  const invParent = new THREE.Matrix4().copy(chosenParent.matrixWorld).invert();
  const localPos = worldTip.applyMatrix4(invParent);
  return { parent: chosenParent, localPos, rootLocalTip };
}

/**
 * Guarantee that `root` contains a `THREE.Object3D` named `'muzzle_anchor'` placed at the
 * exact barrel/canister tip in local barrel space so turret rotation/elevation moves it automatically.
 */
export function ensureMuzzleAnchor(
  root: THREE.Object3D,
  catalogId = '',
): THREE.Object3D {
  const existingNamed = root.getObjectByName(MUZZLE_ANCHOR_NAME);
  if (existingNamed) return existingNamed;

  const live = root.userData.weaponAnchors as LiveWeaponAnchors | undefined;
  if (live?.muzzleAnchor) {
    live.muzzleAnchor.name = MUZZLE_ANCHOR_NAME;
    return live.muzzleAnchor;
  }
  if (live?.launchTubeAnchors?.[0]) {
    live.launchTubeAnchors[0].name = MUZZLE_ANCHOR_NAME;
    live.muzzleAnchor = live.launchTubeAnchors[0];
    return live.launchTubeAnchors[0];
  }

  const derived = computeBarrelBox3MuzzleLocal(root);
  const anchor = new THREE.Object3D();
  anchor.name = MUZZLE_ANCHOR_NAME;
  anchor.position.copy(derived.localPos);
  derived.parent.add(anchor);

  const spec = resolveWeaponHardpoints(catalogId);
  root.userData.weaponAnchors = {
    combatClass: live?.combatClass ?? spec.combatClass,
    muzzleAnchor: anchor,
    launchTubeAnchors: live?.launchTubeAnchors ?? [anchor],
    backblastAnchors: live?.backblastAnchors ?? [],
    launchDirLocal: live?.launchDirLocal ?? spec.launchDirLocal,
  } satisfies LiveWeaponAnchors;

  return anchor;
}

/**
 * Measure a unit's exact local-space muzzle offset & barrel direction from its
 * `'muzzle_anchor'` (or Box3 barrel forward extreme) for deterministic simulation spawning.
 */
export function measureLocalMuzzle(
  root: THREE.Object3D,
  catalogId = '',
): { offset: Vec3; dir: Vec3 } {
  root.updateWorldMatrix(true, true);
  const anchor = ensureMuzzleAnchor(root, catalogId);
  const worldPos = new THREE.Vector3();
  anchor.getWorldPosition(worldPos);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const localPos = worldPos.applyMatrix4(invRoot);

  const worldDir = new THREE.Vector3();
  if (anchor.userData?.muzzleAxis === 'z') {
    anchor.getWorldDirection(worldDir);
  } else {
    const q = new THREE.Quaternion();
    anchor.getWorldQuaternion(q);
    worldDir.set(1, 0, 0).applyQuaternion(q);
  }
  const rootQuat = new THREE.Quaternion();
  root.getWorldQuaternion(rootQuat);
  worldDir.applyQuaternion(rootQuat.invert());
  if (worldDir.lengthSq() < 1e-4) {
    worldDir.set(1, 0, 0);
  } else {
    worldDir.normalize();
  }

  return {
    offset: { x: localPos.x, y: localPos.y, z: localPos.z },
    dir: { x: worldDir.x, y: worldDir.y, z: worldDir.z },
  };
}

/**
 * Sample exact live world-space weapon anchor (`'muzzle_anchor'` / `launchTubeAnchors[i]`)
 * directly from the animated Three.js sub-assembly so raised SAM tubes & traversing turrets
 * fire from their exact physical tip every single frame.
 */
export function getWorldWeaponAnchor(
  root: THREE.Object3D,
  catalogId: string,
  kind: 'muzzle' | 'tube' | 'backblast' = 'muzzle',
  tubeIndex = 0,
): { pos: Vec3; dir: Vec3 } {
  root.updateWorldMatrix(true, true);
  const spec = resolveWeaponHardpoints(catalogId);
  const live = root.userData.weaponAnchors as LiveWeaponAnchors | undefined;

  let node: THREE.Object3D | undefined;
  if (kind === 'tube' && live?.launchTubeAnchors && live.launchTubeAnchors.length > 0) {
    node = live.launchTubeAnchors[tubeIndex % live.launchTubeAnchors.length];
  } else if (kind === 'backblast' && live?.backblastAnchors && live.backblastAnchors.length > 0) {
    node = live.backblastAnchors[tubeIndex % live.backblastAnchors.length];
  } else if (kind === 'muzzle') {
    node = root.getObjectByName(MUZZLE_ANCHOR_NAME) ?? live?.muzzleAnchor ?? ensureMuzzleAnchor(root, catalogId);
  }

  const worldPos = new THREE.Vector3();
  const worldDir = new THREE.Vector3(
    spec.launchDirLocal.x,
    spec.launchDirLocal.y,
    spec.launchDirLocal.z,
  ).normalize();

  if (node) {
    node.getWorldPosition(worldPos);
    if (node.userData?.muzzleAxis === 'z') {
      node.getWorldDirection(worldDir);
    } else {
      const q = new THREE.Quaternion();
      node.getWorldQuaternion(q);
      // Anchor local +X points straight along the barrel / canister tube axis
      const forward = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
      if (forward.lengthSq() > 1e-4) {
        worldDir.copy(forward.normalize());
      }
    }
  } else {
    // Backblast fallback strictly behind root Box3 extreme (never unit center)
    const derived = computeBarrelBox3MuzzleLocal(root);
    const localPt =
      kind === 'backblast'
        ? spec.backblastLocals[tubeIndex % Math.max(1, spec.backblastLocals.length)] ?? {
            x: -Math.max(1.2, derived.rootLocalTip.x * 0.7),
            y: Math.max(0.75, derived.rootLocalTip.y * 0.7),
            z: 0,
          }
        : { x: derived.rootLocalTip.x, y: derived.rootLocalTip.y, z: derived.rootLocalTip.z };
    worldPos.set(localPt.x, localPt.y, localPt.z);
    root.localToWorld(worldPos);
    const rootQuat = new THREE.Quaternion();
    root.getWorldQuaternion(rootQuat);
    worldDir.applyQuaternion(rootQuat).normalize();
  }

  return {
    pos: { x: worldPos.x, y: worldPos.y, z: worldPos.z },
    dir: { x: worldDir.x, y: worldDir.y, z: worldDir.z },
  };
}

export type ImpactSide = 'front' | 'rear' | 'left' | 'right' | 'top';

/** Compute impact side relative to unit local +X forward axis. */
export function classifyImpactSide(
  incomingWorldDir: Vec3,
  unitYawRad: number,
): { side: ImpactSide; localNormal: Vec3 } {
  const cos = Math.cos(-unitYawRad);
  const sin = Math.sin(-unitYawRad);
  // World hit normal faces opposite incoming projectile
  const nx = -incomingWorldDir.x;
  const nz = -incomingWorldDir.z;
  const lx = nx * cos - nz * sin;
  const lz = nx * sin + nz * cos;
  const ly = -incomingWorldDir.y;

  if (Math.abs(ly) > 0.72) {
    return { side: 'top', localNormal: { x: lx, y: ly, z: lz } };
  }
  if (Math.abs(lx) >= Math.abs(lz)) {
    return {
      side: lx >= 0 ? 'front' : 'rear',
      localNormal: { x: lx, y: ly, z: lz },
    };
  }
  return {
    side: lz >= 0 ? 'left' : 'right',
    localNormal: { x: lx, y: ly, z: lz },
  };
}

export interface DetachablePartEntry {
  name: string;
  obj: THREE.Object3D;
  origPos: Vec3;
  origRot: Vec3;
  vel: Vec3;
  rotVel: Vec3;
}

export interface UnitDestructionRig {
  combatClass: UnitCombatClass;
  impactSide: ImpactSide;
  parts: DetachablePartEntry[];
  cookOffGroup: THREE.Group;
  cookOffPuffs: THREE.Mesh[];
  sparkPuffs: THREE.Mesh[];
  dispose: () => void;
}

/**
 * Bind named detachable sub-assemblies (`turret`, `barrel`, `leftTrack`, `rightTrack`,
 * `canisterPod`, `wingLeft`, `wingRight`) inside a unit group and add class-specific
 * directional cook-off smoke / spark FX driven purely by f(t).
 */
export function createUnitDestructionRig(params: {
  unitGroup: THREE.Group;
  combatClass: UnitCombatClass;
  incomingWorldDir: Vec3;
  unitYawRad: number;
  seed?: number;
}): UnitDestructionRig {
  const { unitGroup, combatClass, incomingWorldDir, unitYawRad } = params;
  const seed = params.seed ?? 101;
  const { side, localNormal } = classifyImpactSide(incomingWorldDir, unitYawRad);

  const partNames = [
    'turret',
    'barrel',
    'leftTrack',
    'rightTrack',
    'canisterPod',
    'wingLeft',
    'wingRight',
  ];

  const parts: DetachablePartEntry[] = [];
  for (let i = 0; i < partNames.length; i++) {
    const nm = partNames[i];
    const obj = unitGroup.getObjectByName(nm);
    if (!obj) continue;
    const h = detHash01(seed + i * 5.7);
    const shouldDetach =
      (combatClass === 'tank' &&
        (side === 'rear' || side === 'left' || side === 'right') &&
        (nm === 'turret' || nm === (side === 'left' ? 'leftTrack' : 'rightTrack'))) ||
      (combatClass === 'sam_tel' && nm === 'canisterPod') ||
      (combatClass === 'aircraft' && (nm === 'wingLeft' || nm === 'wingRight')) ||
      (combatClass === 'ifv' && (nm === 'turret' || nm === 'barrel'));

    if (!shouldDetach) continue;

    // Push detached part outward along blast direction + upward pop
    const pushX = -localNormal.x * (combatClass === 'sam_tel' ? 1.8 : 3.2) + (h - 0.5) * 1.4;
    const pushZ = -localNormal.z * 3.0 + (nm.includes('Left') ? 2.4 : nm.includes('Right') ? -2.4 : 0);
    const pushY = combatClass === 'sam_tel' ? 7.8 : nm === 'turret' ? 6.8 : 4.2;

    parts.push({
      name: nm,
      obj,
      origPos: { x: obj.position.x, y: obj.position.y, z: obj.position.z },
      origRot: { x: obj.rotation.x, y: obj.rotation.y, z: obj.rotation.z },
      vel: { x: pushX, y: pushY, z: pushZ },
      rotVel: {
        x: (h - 0.5) * 5.0,
        y: (detHash01(seed + i * 2.3) - 0.5) * 6.5,
        z: nm === 'canisterPod' ? 1.4 : (h - 0.5) * 5.5,
      },
    });
  }

  // Secondary cook-off / spark FX group attached to unit
  const cookOffGroup = new THREE.Group();
  cookOffGroup.name = 'destruction_cookoff_fx';
  cookOffGroup.userData.excludeFromBounds = true;
  cookOffGroup.visible = false;
  unitGroup.add(cookOffGroup);

  const ink = makeInkMat(0x0b1117, 0.72);
  const smokeMat = makeToonMat(combatClass === 'sam_tel' ? 0xf97316 : 0x3a4149, {
    emissive: combatClass === 'sam_tel' ? 0xea580c : 0x111827,
    emissiveIntensity: combatClass === 'sam_tel' ? 0.9 : 0.0,
    transparent: true,
    opacity: 0.85,
  });
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
  const puffGeo = new THREE.DodecahedronGeometry(0.32, 0);
  const sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.28);

  const cookOffPuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const p = addCelMesh(cookOffGroup, puffGeo, smokeMat, ink, { edgeDeg: 32, castShadow: false });
    cookOffPuffs.push(p);
  }
  const sparkPuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(sparkGeo, sparkMat);
    cookOffGroup.add(s);
    sparkPuffs.push(s);
  }

  return {
    combatClass,
    impactSide: side,
    parts,
    cookOffGroup,
    cookOffPuffs,
    sparkPuffs,
    dispose: () => {
      puffGeo.dispose();
      smokeMat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
      ink.dispose();
      cookOffGroup.parent?.remove(cookOffGroup);
    },
  };
}

export function updateUnitDestructionRig(
  rig: UnitDestructionRig,
  localT: number,
  hitSec: number,
): void {
  const dt = localT - hitSec;
  if (dt < 0) {
    rig.cookOffGroup.visible = false;
    for (const p of rig.parts) {
      p.obj.position.set(p.origPos.x, p.origPos.y, p.origPos.z);
      p.obj.rotation.set(p.origRot.x, p.origRot.y, p.origRot.z);
    }
    return;
  }

  rig.cookOffGroup.visible = true;
  // Animate detached sub-assemblies with real ground bounce (restitution = 0.32)
  for (const p of rig.parts) {
    const ball = evalBounceBallistic({
      origin: p.origPos,
      velocity: p.vel,
      dt,
      gravity: 14.5,
      floorY: 0.18,
      restitution: 0.32,
      friction: 0.62,
    });
    p.obj.position.set(ball.pos.x, ball.pos.y, ball.pos.z);
    const decay = ball.settled ? 0.15 : Math.exp(-0.9 * dt);
    p.obj.rotation.set(
      p.origRot.x + p.rotVel.x * Math.min(dt, 1.4) * decay,
      p.origRot.y + p.rotVel.y * Math.min(dt, 1.4) * decay,
      p.origRot.z + p.rotVel.z * Math.min(dt, 1.4) * decay,
    );
  }

  // Class-specific cook-off plume (SAM/TEL rockets skyward; armor smokes from turret ring)
  const riseSpeed = rig.combatClass === 'sam_tel' ? 5.2 : 2.1;
  for (let i = 0; i < rig.cookOffPuffs.length; i++) {
    const u = ((dt * 0.9 + i * 0.16) % 1.0);
    const p = rig.cookOffPuffs[i];
    p.position.set(
      Math.sin(i * 2.4 + dt * 2.1) * (0.28 + u * 0.95),
      0.85 + u * riseSpeed,
      Math.cos(i * 1.9 + dt * 1.8) * (0.28 + u * 0.85),
    );
    const sc = 0.6 + u * (rig.combatClass === 'sam_tel' ? 2.1 : 1.5);
    p.scale.setScalar(sc);
  }

  // Directional spark spray (strongest on frontal armor deflection)
  const sparkActive = dt < 0.65;
  for (let i = 0; i < rig.sparkPuffs.length; i++) {
    const s = rig.sparkPuffs[i];
    s.visible = sparkActive;
    if (!sparkActive) continue;
    const ang = (i - 2) * 0.34;
    const spd = 6.2 + i * 0.8;
    const dirSign = rig.impactSide === 'front' ? 1 : -1;
    s.position.set(
      dirSign * Math.cos(ang) * spd * dt,
      1.2 + Math.abs(Math.sin(ang * 2)) * 2.2 * dt - 4.2 * dt * dt,
      Math.sin(ang) * spd * dt,
    );
    s.rotation.y = ang;
  }
}

/**
 * Directional Wall / Bunker Breach Rig:
 * Leaves undamaged sides & rear standing intact while blowing ONLY the impacted
 * wall section outward along the projectile direction!
 */
export interface DirectionalBreachRig {
  group: THREE.Group;
  dispose: () => void;
}

export function createDirectionalBreachRig(params: {
  center: Vec3;
  size: Vec3;
  incomingWorldDir: Vec3;
  colorHex: number;
  seed?: number;
}): { rig: DirectionalBreachRig; update: (localT: number, impactSec: number) => void } {
  const { center, size, incomingWorldDir, colorHex } = params;
  const seed = params.seed ?? 77;
  const group = new THREE.Group();
  group.name = 'directional_breach_wall';
  group.position.set(center.x, center.y, center.z);

  const ink = makeInkMat(0x0b1117, 0.92);
  const concrete = makeToonMat(colorHex);
  const concreteDark = makeToonMat(0x474f58);
  const disposables: Array<{ dispose: () => void }> = [ink, concrete, concreteDark];

  // Determine impacted face normal along X
  const hitDirX = incomingWorldDir.x >= 0 ? 1 : -1;
  // Undamaged rear + side walls remain standing!
  const backGeo = new THREE.BoxGeometry(size.x * 0.36, size.y, size.z);
  const back = addCelMesh(group, backGeo, concreteDark, ink, { x: hitDirX * size.x * 0.32, y: size.y * 0.5 });
  const sideGeo = new THREE.BoxGeometry(size.x * 0.65, size.y, size.z * 0.24);
  const sideL = addCelMesh(group, sideGeo, concrete, ink, { x: -hitDirX * size.x * 0.14, y: size.y * 0.5, z: size.z * 0.38 });
  const sideR = addCelMesh(group, sideGeo, concrete, ink, { x: -hitDirX * size.x * 0.14, y: size.y * 0.5, z: -size.z * 0.38 });
  disposables.push(backGeo, sideGeo);
  void back;
  void sideL;
  void sideR;

  // Impacted front slab stays whole before impactSec, then shatters outward along projectile dir
  const frontIntactGeo = new THREE.BoxGeometry(size.x * 0.32, size.y * 0.96, size.z * 0.54);
  const frontIntact = addCelMesh(group, frontIntactGeo, concrete, ink, { x: -hitDirX * size.x * 0.34, y: size.y * 0.5 });
  disposables.push(frontIntactGeo);

  const chunks: Array<{ mesh: THREE.Mesh; origin: Vec3; vel: Vec3; rotVel: Vec3 }> = [];
  for (let i = 0; i < 10; i++) {
    const h1 = detHash01(seed + i * 3.1);
    const h2 = detHash01(seed + i * 7.3);
    const h3 = detHash01(seed + i * 11.7);
    const cg = new THREE.BoxGeometry(0.28 + h1 * 0.38, 0.26 + h2 * 0.36, 0.28 + h3 * 0.38);
    const cm = addCelMesh(group, cg, i % 2 === 0 ? concrete : concreteDark, ink, { edgeDeg: 22 });
    cm.visible = false;
    disposables.push(cg);
    chunks.push({
      mesh: cm,
      origin: {
        x: -hitDirX * size.x * 0.34,
        y: 0.3 + h2 * (size.y - 0.5),
        z: (h3 - 0.5) * size.z * 0.52,
      },
      vel: {
        x: hitDirX * (5.2 + h1 * 6.8),
        y: 2.8 + h2 * 4.8,
        z: (h3 - 0.5) * 4.6,
      },
      rotVel: {
        x: (h1 - 0.5) * 8,
        y: (h2 - 0.5) * 8,
        z: (h3 - 0.5) * 8,
      },
    });
  }

  const update = (localT: number, impactSec: number) => {
    const breached = localT >= impactSec;
    frontIntact.visible = !breached;
    const dt = localT - impactSec;
    for (const c of chunks) {
      if (!breached) {
        c.mesh.visible = false;
        continue;
      }
      c.mesh.visible = true;
      const st = evalBounceBallistic({
        origin: c.origin,
        velocity: c.vel,
        dt,
        gravity: 16.5,
        floorY: 0.16,
        restitution: 0.32,
        friction: 0.58,
      });
      c.mesh.position.set(st.pos.x, st.pos.y, st.pos.z);
      const decay = st.settled ? 0 : Math.exp(-1.0 * dt);
      c.mesh.rotation.set(c.rotVel.x * dt * decay, c.rotVel.y * dt * decay, c.rotVel.z * dt * decay);
    }
  };

  return {
    rig: {
      group,
      dispose: () => {
        for (const d of disposables) d.dispose();
      },
    },
    update,
  };
}
