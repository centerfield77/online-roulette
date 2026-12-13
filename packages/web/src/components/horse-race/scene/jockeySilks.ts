import * as THREE from "three";
import { BREECHES_SIDES } from "./jockeyBreeches";

// The torso and trousers share a hem. Leave that boundary alone and cut a
// six-by-six patch in each upper side panel. Its perimeter is the armhole.
const centreRow = 18;
const span = 3;
export const SLEEVE_SIDES = 8 * span;
const column = (side: number) => BREECHES_SIDES * (side > 0 ? 0.25 : 0.75);

export function armholeVertex(side: number, i: number) {
  const d = Math.min(i, SLEEVE_SIDES - i);
  const dx = Math.min(d, span, 4 * span - d) * (i < 4 * span ? -1 : 1);
  const dy = THREE.MathUtils.clamp(2 * span - d, -span, span);
  return (centreRow + dy) * BREECHES_SIDES + column(side) + dx;
}

export function cutArmholes(torso: THREE.BufferGeometry) {
  const triangles: number[] = [];
  const index = torso.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    const row = Math.floor(Math.min(a, b, c) / BREECHES_SIDES);
    const x = Math.min(a % BREECHES_SIDES, b % BREECHES_SIDES, c % BREECHES_SIDES) + 0.5;
    if (Math.abs(row + 0.5 - centreRow) < span &&
      (Math.abs(x - column(1)) < span || Math.abs(x - column(-1)) < span)) continue;
    triangles.push(a, b, c);
  }
  torso.setIndex(triangles);

  // Sample the original curved surface along an oval instead of pulling a
  // sleeve around four sharp corners. Keep both shoulders symmetrical.
  const pos = torso.getAttribute("position");
  const uncut = pos.clone();
  const v = new THREE.Vector3(), neighbour = new THREE.Vector3();
  for (const side of [-1, 1]) {
    for (let i = 0; i < SLEEVE_SIDES; i++) {
      const angle = 2 * Math.PI * i / SLEEVE_SIDES;
      const x = column(side) - span * Math.sin(angle) - 0.44 * side;
      const y = centreRow + span * Math.cos(angle);
      v.setScalar(0);
      for (let r = Math.floor(y); r <= Math.floor(y) + 1; r++) {
        for (let j = Math.floor(x); j <= Math.floor(x) + 1; j++) {
          const blend = (1 - Math.abs(j - x)) * (1 - Math.abs(r - y));
          v.addScaledVector(neighbour.fromBufferAttribute(uncut, r * BREECHES_SIDES + j), blend);
        }
      }
      pos.setXYZ(armholeVertex(side, i), v.x, v.y, v.z);
    }
  }
}

/** Form a sleeve cap between the armhole and the upper arm. Both the cut and
 * its first ring follow the chest exactly. The arm takes up the weight below
 * the shoulder so the print can stretch without opening a gap at the seam. */
export function sewSleeve(torso: THREE.Mesh, sleeve: THREE.BufferGeometry, chest: THREE.Bone, side: number) {
  torso.updateMatrix();
  chest.updateMatrix();
  const body = torso.geometry.getAttribute("position");
  const arm = sleeve.getAttribute("position");
  const end = 4 * 3; // Three rows per interval, ending 29% along the humerus.
  const start = new THREE.Vector3(), control = new THREE.Vector3(), target = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < SLEEVE_SIDES; i++) {
    const angle = 2 * Math.PI * i / SLEEVE_SIDES;
    const outer = side * Math.sin(angle), up = Math.cos(angle);
    start.fromBufferAttribute(body, armholeVertex(side, i)).applyMatrix4(torso.matrix).applyMatrix4(chest.matrix);
    control.set(0.004 - 0.124 * outer - 0.052 * Math.max(0, outer), 0.482 + 0.113 * up,
      side * (0.193 + 0.080 * outer + 0.018 * up)).applyMatrix4(chest.matrix);
    target.fromBufferAttribute(arm, end * SLEEVE_SIDES + i);
    for (let row = 0; row < end; row++) {
      const t = row / end, u = 1 - t;
      p.copy(start).multiplyScalar(u * u).addScaledVector(control, 2 * t * u).addScaledVector(target, t * t);
      arm.setXYZ(row * SLEEVE_SIDES + i, p.x, p.y, p.z);
    }
  }
  sleeve.computeVertexNormals();
}

/** Gather a little extra cloth on the outside of the upper arm as the
 * elbow bends. Bake both silhouettes before splitting the print seam, so
 * normals and shadows follow the cloth and the armhole stays sewn shut. */
export function gatherSleeve(sleeve: THREE.BufferGeometry, side: number, seed: number) {
  const { position, normal, uv } = sleeve.attributes;
  const bent = sleeve.clone();
  const target = bent.attributes.position;
  const phase = (seed % 29) * 0.13;
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const s = (0.390 - uv.getY(i)) / 0.386;
    if (s <= 0.16 || s >= 0.56) continue;
    const a = 2 * Math.PI * uv.getX(i);
    const exposed = THREE.MathUtils.smoothstep(side * Math.sin(a), -0.47, 0.62);
    const loose = exposed * THREE.MathUtils.smoothstep(s, 0.16, 0.29)
      * (1 - THREE.MathUtils.smoothstep(s, 0.32, 0.56));
    const fold = 32 * s + 1.8 * Math.cos(a + 6 * s) + phase;
    n.fromBufferAttribute(normal, i);
    p.fromBufferAttribute(position, i).addScaledVector(n, loose * (0.005 + 0.0035 * Math.cos(fold)));
    position.setXYZ(i, p.x, p.y, p.z);
    p.addScaledVector(n, loose * (0.004 + 0.006 * Math.sin(fold)));
    target.setXYZ(i, p.x, p.y, p.z);
  }
  sleeve.computeVertexNormals();
  bent.computeVertexNormals();
  sleeve.morphAttributes.position = [target];
  sleeve.morphAttributes.normal = [bent.attributes.normal];
  bent.dispose();
}
