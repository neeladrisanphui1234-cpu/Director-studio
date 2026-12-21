/**
 * dioramaBlackSilSoldiers.ts
 * Matte-black cel-ink tactical soldiers with crisp swappable gear
 * (no goofy faces — solid #11151b body + sharp armor/helmet/weapon silhouettes)
 * + deterministic transport-drop spawn trajectories (planes/IFVs, never popping from nowhere!).
 */

import * as THREE from 'three';
import type { Vec3 } from './dioramaCollisionAndPhysics';
import { makeCelToonMaterial } from './dioramaMotionRig';

export type TacticalHelmetKind =
  | 'ops_core'
  | 'nvg_quad'
  | 'ww1_brodie'
  | 'ww2_m1'
  | 'scifi_visor'
  | 'officer_cap'
  | 'boonie_hood'
  | 'para_helmet';
export type TacticalWeaponKind =
  | 'rifle'
  | 'lmg'
  | 'sniper'
  | 'rpg'
  | 'rail_carbine'
  | 'smg_officer'
  | 'para_carbine';

export interface BlackSoldierRig {
  group: THREE.Group;
  torso: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  weaponPivot: THREE.Group;
  muzzlePoint: THREE.Object3D;
  dispose: () => void;
}

export function createBlackSilSoldier(options?: {
  factionAccentHex?: number;
  uniformHex?: number;
  gearHex?: number;
  helmet?: TacticalHelmetKind;
  weapon?: TacticalWeaponKind;
  hasPlateCarrier?: boolean;
  hasRadioPack?: boolean;
  hasReservePack?: boolean;
  hasRpgPack?: boolean;
  inkHex?: number;
}): BlackSoldierRig {
  const accent = options?.factionAccentHex ?? 0x38bdf8;
  const helmet = options?.helmet ?? 'ops_core';
  const weapon = options?.weapon ?? 'rifle';
  const ink = options?.inkHex ?? 0x0b1117;
  const bodyColor = options?.uniformHex ?? 0x161d26;
  const gearColor = options?.gearHex ?? 0x2a3542;

  const group = new THREE.Group();
  const torso = new THREE.Group();
  torso.position.y = 0.78;
  group.add(torso);

  const disposables: Array<{ dispose: () => void }> = [];
  const makeBox = (
    w: number,
    h: number,
    d: number,
    color: number,
    role?: 'uniform' | 'gear' | 'accent' | 'band',
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mat = makeCelToonMaterial(color);
    const m = new THREE.Mesh(geo, mat);
    if (role) m.userData.soldierPart = role;
    const eGeo = new THREE.EdgesGeometry(geo, 22);
    const eMat = new THREE.LineBasicMaterial({ color: ink });
    const edges = new THREE.LineSegments(eGeo, eMat);
    edges.userData.excludeFromBounds = true;
    m.add(edges);
    disposables.push(geo, mat, eGeo, eMat);
    return m;
  };

  // Legs (articulated at hip socket y=0.78) + boots grounded cleanly at y=0.0
  const leftLeg = makeBox(0.19, 0.78, 0.21, bodyColor, 'uniform');
  leftLeg.position.set(0, 0.39, 0.14);
  group.add(leftLeg);

  const rightLeg = makeBox(0.19, 0.78, 0.21, bodyColor, 'uniform');
  rightLeg.position.set(0, 0.39, -0.14);
  group.add(rightLeg);

  const bootL = makeBox(0.24, 0.12, 0.22, 0x0e1318);
  bootL.position.set(0.04, -0.33, 0);
  leftLeg.add(bootL);
  const bootR = makeBox(0.24, 0.12, 0.22, 0x0e1318);
  bootR.position.set(0.04, -0.33, 0);
  rightLeg.add(bootR);

  // Solid stationary hip socket + torso pelvis + waist belt (zero waist/leg gap in any pose)
  const hipSocket = makeBox(0.28, 0.18, 0.45, bodyColor, 'uniform');
  hipSocket.position.set(0, 0.75, 0);
  group.add(hipSocket);

  const pelvis = makeBox(0.31, 0.24, 0.47, bodyColor, 'uniform');
  pelvis.position.set(0, -0.02, 0);
  torso.add(pelvis);

  const belt = makeBox(0.34, 0.07, 0.50, gearColor, 'gear');
  belt.position.set(0.01, 0.05, 0);
  torso.add(belt);

  // Core torso + blocky shoulder arms (no uncanny fingers)
  const chest = makeBox(0.32, 0.62, 0.48, bodyColor, 'uniform');
  chest.position.y = 0.28;
  torso.add(chest);

  const leftArm = makeBox(0.14, 0.42, 0.13, bodyColor, 'uniform');
  leftArm.position.set(0.06, 0.32, -0.29);
  leftArm.rotation.z = 0.65;
  torso.add(leftArm);

  const rightArm = makeBox(0.14, 0.42, 0.13, bodyColor, 'uniform');
  rightArm.position.set(0.08, 0.34, 0.29);
  rightArm.rotation.z = 0.85;
  torso.add(rightArm);

  if (options?.hasPlateCarrier !== false) {
    const vest = makeBox(0.38, 0.42, 0.42, gearColor, 'gear');
    vest.position.set(0.02, 0.30, 0);
    torso.add(vest);
    const magPouch = makeBox(0.12, 0.14, 0.34, 0x1e2630);
    magPouch.position.set(0.2, 0.22, 0);
    torso.add(magPouch);
    const stripe = makeBox(0.39, 0.07, 0.52, accent, 'accent');
    stripe.position.set(0.02, 0.46, 0);
    torso.add(stripe);
  }

  // Officer chest binoculars + epaulettes
  if (helmet === 'officer_cap') {
    const bino = makeBox(0.12, 0.1, 0.22, 0x1e293b);
    bino.position.set(0.2, 0.38, 0);
    torso.add(bino);
    const epL = makeBox(0.14, 0.04, 0.12, 0xfacc15);
    epL.position.set(0.02, 0.6, -0.22);
    torso.add(epL);
    const epR = makeBox(0.14, 0.04, 0.12, 0xfacc15);
    epR.position.set(0.02, 0.6, 0.22);
    torso.add(epR);
  }

  // Role-specific backpacks
  if (options?.hasRadioPack) {
    const pack = makeBox(0.2, 0.44, 0.34, gearColor, 'gear');
    pack.position.set(-0.24, 0.32, 0);
    torso.add(pack);
    const radioTop = makeBox(0.12, 0.08, 0.26, 0x334155);
    radioTop.position.set(-0.24, 0.56, 0);
    torso.add(radioTop);
    const ant = makeBox(0.028, 0.72, 0.028, 0x94a3b8);
    ant.position.set(-0.26, 0.92, -0.1);
    torso.add(ant);
  } else if (options?.hasRpgPack) {
    const pack = makeBox(0.18, 0.4, 0.3, gearColor, 'gear');
    pack.position.set(-0.23, 0.32, 0);
    torso.add(pack);
    for (const tz of [-0.08, 0.08]) {
      const rTube = makeBox(0.09, 0.58, 0.09, 0x4b5548);
      rTube.position.set(-0.27, 0.42, tz);
      rTube.rotation.z = 0.14;
      torso.add(rTube);
    }
  } else if (options?.hasReservePack) {
    const backPack = makeBox(0.22, 0.46, 0.36, gearColor, 'gear');
    backPack.position.set(-0.24, 0.32, 0);
    torso.add(backPack);
    const reserve = makeBox(0.18, 0.2, 0.28, 0xd6d3d1);
    reserve.position.set(0.24, 0.18, 0);
    torso.add(reserve);
  }

  // Head (pure minimal cel-ink silhouette, zero eyes/noses/mouths)
  const head = makeBox(0.24, 0.25, 0.24, 0x11151b);
  head.position.set(0.02, 0.74, 0);
  torso.add(head);

  if (helmet === 'ww1_brodie') {
    const brim = makeBox(0.48, 0.05, 0.48, 0x5c5340);
    brim.position.set(0.02, 0.85, 0);
    torso.add(brim);
    const dome = makeBox(0.28, 0.14, 0.28, 0x5c5340);
    dome.position.set(0.02, 0.91, 0);
    torso.add(dome);
    const band = makeBox(0.3, 0.045, 0.3, accent, 'band');
    band.position.set(0.02, 0.87, 0);
    torso.add(band);
  } else if (helmet === 'officer_cap') {
    const crown = makeBox(0.32, 0.14, 0.32, gearColor, 'gear');
    crown.position.set(0.02, 0.89, 0);
    torso.add(crown);
    const visor = makeBox(0.18, 0.04, 0.26, 0x0b1117);
    visor.position.set(0.16, 0.82, 0);
    torso.add(visor);
    const band = makeBox(0.33, 0.045, 0.33, accent, 'band');
    band.position.set(0.02, 0.84, 0);
    torso.add(band);
  } else if (helmet === 'boonie_hood') {
    const hood = makeBox(0.31, 0.22, 0.31, gearColor, 'gear');
    hood.position.set(0.01, 0.82, 0);
    torso.add(hood);
    const brim = makeBox(0.42, 0.045, 0.42, gearColor, 'gear');
    brim.position.set(0.02, 0.83, 0);
    torso.add(brim);
    const band = makeBox(0.32, 0.04, 0.32, accent, 'band');
    band.position.set(0.01, 0.86, 0);
    torso.add(band);
  } else if (helmet === 'scifi_visor') {
    const helm = makeBox(0.31, 0.29, 0.31, gearColor, 'gear');
    helm.position.set(0.03, 0.78, 0);
    torso.add(helm);
    const visor = makeBox(0.08, 0.1, 0.26, accent, 'band');
    visor.position.set(0.18, 0.77, 0);
    torso.add(visor);
  } else if (helmet === 'para_helmet') {
    const helm = makeBox(0.32, 0.22, 0.32, gearColor, 'gear');
    helm.position.set(0.02, 0.84, 0);
    torso.add(helm);
    const goggle = makeBox(0.09, 0.08, 0.26, 0x94a3b8);
    goggle.position.set(0.17, 0.85, 0);
    torso.add(goggle);
    const band = makeBox(0.33, 0.045, 0.33, accent, 'band');
    band.position.set(0.02, 0.81, 0);
    torso.add(band);
  } else {
    const helm = makeBox(0.3, 0.19, 0.3, gearColor, 'gear');
    helm.position.set(0.02, 0.84, 0);
    torso.add(helm);
    const band = makeBox(0.31, 0.045, 0.31, accent, 'band');
    band.position.set(0.02, 0.8, 0);
    torso.add(band);
    if (helmet === 'nvg_quad') {
      const nvg = makeBox(0.14, 0.08, 0.22, 0x10b981);
      nvg.position.set(0.2, 0.81, 0);
      torso.add(nvg);
    }
  }

  // Distinct weapon silhouettes (+X forward)
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.12, weapon === 'rpg' ? 0.56 : 0.35, 0.26);
  torso.add(weaponPivot);

  const wLen =
    weapon === 'sniper'
      ? 1.38
      : weapon === 'rpg'
        ? 1.24
        : weapon === 'lmg'
          ? 1.04
          : weapon === 'smg_officer'
            ? 0.56
            : weapon === 'para_carbine'
              ? 0.66
              : 0.82;
  const wColor = weapon === 'rail_carbine' ? accent : 0x1f2937;
  const wMesh = makeBox(
    wLen,
    weapon === 'rpg' ? 0.12 : weapon === 'lmg' ? 0.11 : 0.09,
    weapon === 'rpg' ? 0.12 : 0.085,
    wColor,
    weapon === 'rail_carbine' ? 'accent' : undefined,
  );
  wMesh.position.set(weapon === 'rpg' ? wLen * 0.22 : wLen * 0.42, 0, 0);
  weaponPivot.add(wMesh);

  if (weapon === 'rpg') {
    // Flared RPG warhead cone + rear exhaust bell
    const headConeGeo = new THREE.ConeGeometry(0.11, 0.3, 6);
    headConeGeo.rotateZ(-Math.PI / 2);
    const headMat = makeCelToonMaterial(0x5d6b4e);
    const warhead = new THREE.Mesh(headConeGeo, headMat);
    warhead.position.set(wLen * 0.72 + 0.12, 0, 0);
    weaponPivot.add(warhead);
    const bellGeo = new THREE.CylinderGeometry(0.06, 0.1, 0.18, 6);
    bellGeo.rotateZ(Math.PI / 2);
    const bell = new THREE.Mesh(bellGeo, makeCelToonMaterial(0x334155));
    bell.position.set(-0.36, 0, 0);
    weaponPivot.add(bell);
    disposables.push(headConeGeo, headMat, bellGeo);
  } else if (weapon === 'sniper') {
    const scope = makeBox(0.32, 0.08, 0.07, 0x0f172a);
    scope.position.set(0.36, 0.095, 0);
    weaponPivot.add(scope);
    const bipod = makeBox(0.04, 0.24, 0.16, 0x334155);
    bipod.position.set(0.92, -0.14, 0);
    weaponPivot.add(bipod);
  } else if (weapon === 'lmg') {
    const drum = makeBox(0.16, 0.16, 0.14, 0x475569);
    drum.position.set(0.38, -0.11, 0);
    weaponPivot.add(drum);
    const bipod = makeBox(0.04, 0.22, 0.18, 0x334155);
    bipod.position.set(0.84, -0.12, 0);
    weaponPivot.add(bipod);
  }

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.name = 'muzzle_anchor';
  muzzlePoint.position.set(weapon === 'rpg' ? wLen * 0.85 : wLen * 0.94, 0, 0);
  weaponPivot.add(muzzlePoint);

  const liveAnchors = {
    combatClass: 'infantry' as const,
    muzzleAnchor: muzzlePoint,
    launchTubeAnchors: [muzzlePoint],
    backblastAnchors: weapon === 'rpg' ? [weaponPivot] : [],
    launchDirLocal: { x: 1, y: 0.04, z: 0 },
  };
  group.userData.weaponAnchors = liveAnchors;

  return {
    group,
    torso,
    leftLeg,
    rightLeg,
    weaponPivot,
    muzzlePoint,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export type SoldierActionPose = 'march' | 'sprint' | 'crouch_cover' | 'fire_burst' | 'drop_in';

/** Deterministic f(t) pose updater for matte-black tactical soldiers. */
export function updateBlackSilSoldierPose(
  rig: BlackSoldierRig,
  pose: SoldierActionPose,
  localT: number,
  phaseOffset = 0,
): void {
  const ph = localT * (pose === 'sprint' ? 13.5 : 8.2) + phaseOffset;
  if (pose === 'march' || pose === 'sprint') {
    const swing = pose === 'sprint' ? 0.52 : 0.32;
    rig.leftLeg.rotation.z = Math.sin(ph) * swing;
    rig.rightLeg.rotation.z = -Math.sin(ph) * swing;
    rig.torso.position.y = 0.78 + Math.abs(Math.cos(ph)) * 0.04;
    rig.torso.rotation.z = pose === 'sprint' ? -0.16 : -0.05;
    rig.weaponPivot.position.x = 0.12;
  } else if (pose === 'crouch_cover') {
    rig.leftLeg.rotation.z = 0.5;
    rig.rightLeg.rotation.z = -0.3;
    rig.torso.position.y = 0.58;
    rig.torso.rotation.z = -0.2;
    rig.weaponPivot.position.x = 0.16;
  } else if (pose === 'fire_burst') {
    const recoil = Math.max(0, Math.sin(localT * 38 + phaseOffset)) * 0.07;
    rig.leftLeg.rotation.z = 0.14;
    rig.rightLeg.rotation.z = -0.14;
    rig.torso.position.y = 0.76;
    rig.torso.rotation.z = -0.08 + recoil * 0.6;
    rig.weaponPivot.position.x = 0.12 - recoil;
  } else {
    // drop_in (exiting plane/IFV with braced knees)
    rig.leftLeg.rotation.z = 0.28;
    rig.rightLeg.rotation.z = 0.18;
    rig.torso.position.y = 0.74;
    rig.torso.rotation.z = -0.1;
  }
}

/**
 * Deterministic pairwise XZ separation enforcing minimum radius spacing
 * so squad soldiers (and weapons/packs) never clip through each other.
 */
export function enforceSquadMinSeparation(
  positions: ReadonlyArray<readonly [number, number]>,
  minDist = 1.35,
  passes = 8,
): Array<[number, number]> {
  const out: Array<[number, number]> = positions.map(([x, z]) => [x, z]);
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const dx = out[j][0] - out[i][0];
        const dz = out[j][1] - out[i][1];
        const dist = Math.hypot(dx, dz);
        if (dist < minDist) {
          const ang = (i * 2.1 + j * 3.7 + p * 0.5) % (Math.PI * 2);
          const nx = dist > 1e-4 ? dx / dist : Math.cos(ang);
          const nz = dist > 1e-4 ? dz / dist : Math.sin(ang);
          const push = (minDist - dist) * 0.5;
          out[i][0] -= nx * push;
          out[i][1] -= nz * push;
          out[j][0] += nx * push;
          out[j][1] += nz * push;
        }
      }
    }
  }
  return out;
}

/**
 * Transport-exit deployment trajectory so soldiers NEVER spawn out of nowhere:
 * stays stowed inside carrier until `dropSec`, then glides down/out to `landingPos`.
 */
export function evalTransportExitSpawn(params: {
  t: number;
  dropSec: number;
  landSec: number;
  getCarrierPos: (time: number) => Vec3;
  landingPos: Vec3;
}): { pos: Vec3; visible: boolean; landed: boolean } {
  const { t, dropSec, landSec, getCarrierPos, landingPos } = params;
  if (t < dropSec) {
    return { pos: getCarrierPos(t), visible: false, landed: false };
  }
  if (t >= landSec) {
    return { pos: landingPos, visible: true, landed: true };
  }
  const u = (t - dropSec) / Math.max(0.1, landSec - dropSec);
  const start = getCarrierPos(dropSec);
  const ease = 1 - Math.pow(1 - u, 2.0);
  const sway = Math.sin(u * Math.PI * 3.0) * (1 - u) * 0.45;
  return {
    pos: {
      x: start.x + (landingPos.x - start.x) * ease + sway,
      y: start.y + (landingPos.y - start.y) * Math.pow(u, 1.3),
      z: start.z + (landingPos.z - start.z) * ease,
    },
    visible: true,
    landed: false,
  };
}
