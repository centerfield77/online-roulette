import * as THREE from "three";
import type { JockeyPoseInput } from "./jockeyPose";

export const BIT_RING = { x: 0.533, y: -0.081, z: 0.124, radius: 0.027 } as const;
const REIN_ANCHOR = [BIT_RING.x - BIT_RING.radius * Math.SQRT1_2, BIT_RING.y - BIT_RING.radius * Math.SQRT1_2, BIT_RING.z];

// The 16 mm webbing is flat with a burnished bevel. The grip is thicker.
// Each entry holds the section position and corresponding outward normal.
const section = [
  [1, 0, 1, 0], [0.91, 0.84, 0.58, 0.815], [0.72, 1, 0, 1],
  [-0.72, 1, 0, 1], [-0.91, 0.84, -0.58, 0.815], [-1, 0, -1, 0],
  [-0.91, -0.84, -0.58, -0.815], [-0.72, -1, 0, -1],
  [0.72, -1, 0, -1], [0.91, -0.84, 0.58, -0.815],
];
const spans = 16;
const fold = Array.from({ length: 8 }, (_, i) => {
  const a = Math.min(i + 1, 6) * Math.PI / 6;
  return { forward: i < 6 ? Math.sin(a) * 0.007 : i === 6 ? -0.022 : -0.070,
    out: i < 6 ? Math.cos(a) * 0.007 : -0.002,
    sin: Math.sin(a), cos: Math.cos(a) };
});
const rows = spans + 1 + fold.length;
const n = section.length;
const { lerp, smoothstep } = THREE.MathUtils;

/** Deform a pair of reins in the body frame. Both the slack and its travelling
 * ripple are functions of the current pose, including when scrubbing a replay. */
export class Reins {
  readonly mesh: THREE.Mesh;
  private readonly path = Array.from({ length: spans + 1 }, () => new THREE.Vector3());
  private readonly tangent = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly across = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly centre = new THREE.Vector3();
  private readonly positions = new THREE.BufferAttribute(new Float32Array(2 * rows * n * 3), 3);
  private readonly normals = new THREE.BufferAttribute(new Float32Array(2 * rows * n * 3), 3);

  constructor(material: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", this.positions.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("normal", this.normals.setUsage(THREE.DynamicDrawUsage));
    const uv: number[] = [], indices: number[] = [];
    for (let side = 0; side < 2; side++) {
      for (let row = 0; row < rows; row++) {
        const start = (side * rows + row) * n;
        const distance = row <= spans ? 1.22 * (1 - row / spans)
          : row <= spans + 6 ? (row - spans) * 0.0037 : 0.022 - fold[row - spans - 1].forward;
        for (let j = 0; j < n; j++) {
          const a = start + j, b = start + (j + 1) % n;
          if (row < rows - 1) indices.push(a, b, a + n, b, b + n, a + n);
          uv.push(2 + distance, section[j][0]);
        }
      }
    }
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
  }

  pose(neck: THREE.Group, head: THREE.Group, hands: readonly [THREE.Vector3, THREE.Vector3],
    motion?: Pick<JockeyPoseInput, "phase" | "speed" | "runOut" | "turnLean">) {
    neck.updateMatrix(); head.updateMatrix();
    const m = neck.matrix.elements;
    const { path, tangent, up, across, normal, centre } = this;
    const bit = path[spans];
    const running = smoothstep(motion?.speed ?? 0, 2, 15);
    for (let k = 0; k < 2; k++) {
      const side = k * 2 - 1;
      bit.set(REIN_ANCHOR[0], REIN_ANCHOR[1], REIN_ANCHOR[2] * side).applyMatrix4(head.matrix).applyMatrix4(neck.matrix);
      const hand = hands[k];
      const phase = (motion?.phase ?? 0) - side * 0.45;
      const contact = smoothstep(hand.distanceTo(bit), 0.85, 1.29);
      const slack = lerp(0.106, 0.023, contact) + 0.04 * (motion?.runOut ?? 0) - side * 0.05 * (motion?.turnLean ?? 0);
      for (let row = 0; row < spans; row++) {
        const t = row / spans, sag = 4 * t * (1 - t);
        const p = path[row].lerpVectors(hand, bit, t);
        p.y -= slack * sag * (1 + 0.29 * running * Math.sin(phase - 4.7 * t));

        // The line leaves the hand at the crest, rides over the neck's
        // elliptical section, then clears it on the way to the mouth.
        const dx = p.x - m[12], dy = p.y - m[13];
        const along = dx * m[0] + dy * m[1];
        const height = (dx * m[4] + dy * m[5] - 0.023) / Math.max(0.1, 0.373 - 0.246 * along);
        // Allow for the raised splenius and jugular ridge of the race skin.
        const clearance = (0.294 - 0.182 * along) * Math.sqrt(Math.max(0, 1 - height * height));
        const bow = sag * (0.069 * (1.65 - 1.44 * t) + 0.012 * running * Math.sin(phase - t * 3.6));
        const gap = clearance - side * p.z - bow;
        p.z += side * (bow + 0.5 * (gap + Math.sqrt(gap * gap + 0.0004)) * smoothstep(t, 0, 0.076));
      }
      for (let row = 0; row < rows; row++) {
        const roll = fold[row - spans - 1];
        if (!roll) {
          const t = row / spans;
          tangent.subVectors(path[Math.min(row + 1, spans)], path[Math.max(row - 1, 0)]).normalize();
          const twist = side * (1 - t) * (0.97 - t + 0.37 * running * Math.sin(phase - 5.8 * t));
          up.set(-tangent.y, tangent.x, 0).normalize().applyAxisAngle(tangent, twist);
          across.crossVectors(tangent, up);
          normal.copy(across);
          centre.copy(path[row]).addScaledVector(across, side * 0.007 * smoothstep(t, 0.88, 1));
        } else {
          // Wrap through the ring and return beneath the load-bearing strap.
          centre.copy(bit).addScaledVector(tangent, roll.forward).addScaledVector(across, side * roll.out);
          normal.copy(across).multiplyScalar(roll.cos).addScaledVector(tangent, side * roll.sin);
        }
        const start = (k * rows + row) * n;
        const grip = 1 - smoothstep(row, 6, 8);
        for (let j = 0; j < n; j++) {
          const s = section[j], y = s[0] * (0.008 + grip * 0.001), z = s[1] * (0.0018 + grip * 0.0013);
          this.positions.setXYZ(start + j, centre.x + up.x * y + normal.x * z,
            centre.y + up.y * y + normal.y * z, centre.z + up.z * y + normal.z * z);
          this.normals.setXYZ(start + j, up.x * s[2] + normal.x * s[3],
            up.y * s[2] + normal.y * s[3], up.z * s[2] + normal.z * s[3]);
        }
      }
    }
    this.positions.needsUpdate = this.normals.needsUpdate = true;
  }
}
