import * as THREE from 'three';

export interface AutoFrameResult {
  center: THREE.Vector3;
  size: THREE.Vector3; // x = Length (+X), y = Height (+Y), z = Width (+Z)
  radius: number;
  distance: number;
  minDistance: number;
  maxDistance: number;
  padding: number;
}

/**
 * Compute bounding box across solid geometry inside `roots`
 * (skips debug overlays / translucent wakes tagged `userData.excludeFromBounds = true`).
 */
export function computeSolidBoundingBox(roots: THREE.Object3D | THREE.Object3D[]): THREE.Box3 {
  const list = Array.isArray(roots) ? roots : [roots];
  const box = new THREE.Box3();
  const meshBox = new THREE.Box3();

  for (const root of list) {
    root.updateMatrixWorld(true);
    root.traverse((obj) => {
      if (obj.userData?.excludeFromBounds) return;
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      // Exclude ShaderMaterial foam wakes and additive plumes so silhouette framing stays centered
      if (mesh.material instanceof THREE.ShaderMaterial) return;
      if (
        mesh.material instanceof THREE.MeshBasicMaterial &&
        mesh.material.blending === THREE.AdditiveBlending
      ) {
        return;
      }
      mesh.geometry.computeBoundingBox();
      if (mesh.geometry.boundingBox) {
        meshBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
        box.union(meshBox);
      }
    });
  }

  if (box.isEmpty()) {
    box.set(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
  }
  return box;
}

/**
 * Auto-frame camera strictly from bounding sphere radius, FOV, and viewport aspect:
 *   distance = (radius / Math.sin(effectiveFovRad / 2)) * padding
 *   padding = 1.65 in 9:16 portrait (aspect < 1), 1.45 in landscape
 *   minDistance = radius * 1.4, maxDistance = radius * 6.0
 */
export function computeAutoFrameCamera(
  roots: THREE.Object3D | THREE.Object3D[],
  aspect: number,
  fovDeg = 42,
): AutoFrameResult {
  const box = computeSolidBoundingBox(roots);
  const size = box.getSize(new THREE.Vector3());
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  if (!Number.isFinite(sphere.center.x)) sphere.center.x = 0;
  if (!Number.isFinite(sphere.center.y)) sphere.center.y = 0;
  if (!Number.isFinite(sphere.center.z)) sphere.center.z = 0;
  const radius = Math.max(0.5, Number.isFinite(sphere.radius) ? sphere.radius : 1.0);

  const rawAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 9 / 16;
  const safeAspect = Math.max(0.25, rawAspect);
  const safeFovDeg = Number.isFinite(fovDeg) ? Math.max(20, Math.min(90, fovDeg)) : 42;
  const fovRad = THREE.MathUtils.degToRad(safeFovDeg);
  const hFovRad = 2 * Math.atan(Math.tan(fovRad * 0.5) * safeAspect);
  const effectiveFovRad = safeAspect < 1 ? Math.min(fovRad, hFovRad) : fovRad;

  const padding = safeAspect < 1 ? 1.65 : 1.45;
  const distance = (radius / Math.sin(effectiveFovRad * 0.5)) * padding;

  return {
    center: sphere.center,
    size,
    radius,
    distance,
    minDistance: radius * 1.4,
    maxDistance: radius * 6.0,
    padding,
  };
}

/**
 * Compute generous 2x2 grid spacing (>= 1.8x longest asset dimension)
 * so neighboring assets never touch or crowd each other.
 */
export function computeGenerousGridSpacing(roots: THREE.Object3D[]): number {
  let maxDim = 4;
  for (const root of roots) {
    const box = computeSolidBoundingBox(root);
    const size = box.getSize(new THREE.Vector3());
    const longest = Math.max(size.x, size.y, size.z);
    if (longest > maxDim) maxDim = longest;
  }
  return maxDim * 1.85;
}
