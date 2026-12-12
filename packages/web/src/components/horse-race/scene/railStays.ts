import * as THREE from "three";
import { nearestCoursePoint } from "../../../utils/trackPath";

type GroundLevel = (x: number, z: number) => number;
const profile = (inner: boolean) => inner
  ? { top: 0.64, heel: -0.436, toe: -1.23 }
  : { top: 0.83, heel: 0, toe: -0.84 };

/** Both glTF rail types face the runners along +Z. Keep the attachment
 * on the post as the ground drops away on its field side. */
export function railStayTransforms(inner: boolean, matrices: THREE.Matrix4[], groundLevel: GroundLevel) {
  const { top, toe } = profile(inner);
  const foot = new THREE.Vector3();
  const stays: THREE.Matrix4[] = [];
  for (const transform of matrices) {
    const e = transform.elements;
    // Slivers closing oblique ends have no room for another brace.
    if (e[0] ** 2 + e[2] ** 2 < 0.20) continue;
    foot.set(0, 0, toe).applyMatrix4(transform);
    if (nearestCoursePoint(foot.x, foot.z).clearance < 0.25) continue;
    const ground = groundLevel(foot.x, foot.z);
    const rise = e[13] + e[5] * top - ground;
    if (rise < 0.16) continue;
    // Keep the collar and bolt round even when a module is cut short.
    const stay = transform.clone();
    const s = stay.elements;
    s[0] = e[10];
    s[1] = 0;
    s[2] = -e[8];
    s[5] = rise / top;
    s[13] = ground;
    stays.push(stay);
  }
  return stays;
}

/** Sweep rings for the pipe, fixing and ground socket into one indexed
 * mesh. The colours include a little occlusion under the rolled edges. */
export function createRailStay(inner: boolean) {
  const { top, heel, toe } = profile(inner);
  const position: number[] = [], color: number[] = [], indices: number[] = [];
  const paint = new THREE.Color("#31654c"), zinc = new THREE.Color("#7a887b"), boot = new THREE.Color("#303d36");
  const ring = (x: number, y: number, z: number, radius: number, tint: THREE.Color, angle = 0, join = true) => {
    const start = position.length / 3;
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * i / 4;
      const r = radius * Math.sin(a);
      position.push(x + radius * Math.cos(a), y + r * Math.sin(angle), z - r * Math.cos(angle));
      color.push(tint.r, tint.g, tint.b);
      if (join) {
        const p = start + i, q = start + (i + 1) % 8;
        indices.push(p - 8, q - 8, p, p, q - 8, q);
      }
    }
  };
  // The socket penetrates the sloping verge, unlike a bar cut flush to
  // a horizontal plane. A lip and a short neck lead into the tube.
  ring(0, -0.19, toe, 0.073, boot, 0, false);
  ring(0, 0.030, toe, 0.073, boot);
  ring(0, 0.042, toe, 0.065, zinc);
  ring(0, 0.049, toe, 0.039, boot);
  ring(0, 0.073, toe, 0.038, paint);
  const angle = Math.atan2(heel - toe - 0.019, top - 0.108);
  ring(0, 0.108, toe + 0.019, 0.031, paint, angle);
  ring(0, top, heel, 0.031, paint, angle);
  // A split collar wraps around the upright at the upper joint.
  ring(0, top - 0.059, heel, 0.042, boot, 0, false);
  ring(0, top - 0.048, heel, 0.053, paint);
  ring(0, top + 0.043, heel, 0.053, paint);
  ring(0, top + 0.056, heel, 0.041, zinc);
  // The bolt is visible end-on with the long lens. A bevel and flat
  // head on each side share the same buffer and draw as the collar.
  for (const side of [-1, 1]) {
    const start = position.length / 3;
    for (let i = 0; i < 6; i++) {
      const a = side * Math.PI * i / 3;
      const y = Math.cos(a), z = Math.sin(a);
      position.push(side * 0.043, top + y * 0.021, heel + z * 0.021,
                    side * 0.064, top + y * 0.014, heel + z * 0.014);
      color.push(boot.r, boot.g, boot.b, zinc.r, zinc.g, zinc.b);
      const p = start + i * 2, q = start + ((i + 1) % 6) * 2;
      indices.push(p, q, p + 1, p + 1, q, q + 1);
      if (i > 0 && i < 5) indices.push(start + 1, p + 1, q + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
