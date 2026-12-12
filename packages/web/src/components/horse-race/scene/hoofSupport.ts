import * as THREE from "three";
import type { CoursePath, TrackPoint } from "../../../utils/trackPath";

// The last ring of hoof() in horseAnatomy.ts, after its -90° rotation.
// Relative to the ankle, the flat sole runs from the heel to the toe.
const HEEL = -0.012;
export const TOE = 0.126;
export const SOLE_CENTER = (HEEL + TOE) / 2;
export const SOLE_DEPTH = 0.173;
export interface HoofSupport {
  ankleY: number;
  pitch: number;
}

export function gradeAt(path: CoursePath, s: number, lateral: number, sample: TrackPoint) {
  const before = path.pointAt(s - 1, lateral, sample);
  const x = before.x, y = before.y, z = before.z;
  const after = path.pointAt(s + 1, lateral, sample);
  const length = Math.hypot(after.x - x, after.z - z);
  return length > 0 ? (after.y - y) / length : 0;
}

// Solve the lowest point of the rotated hoof against y = grade * x.
// At push-off the toe is the pivot. Only the heel rises; the toe may not
// rotate down into the ground. Ease back to the free swing above the turf.
export function supportHoof(
  x: number, clearance: number, pitch: number, grade: number, out: HoofSupport,
) {
  const contact = 1 - THREE.MathUtils.smoothstep(clearance, 0.035, 0.16);
  const tilt = pitch + Math.atan(grade) * contact;
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  const slope = grade * cos - sin;
  const pivot = slope >= 0 ? TOE : HEEL;
  const level = grade * x + SOLE_DEPTH * (cos + grade * sin) + pivot * slope;
  out.ankleY = clearance + THREE.MathUtils.lerp(SOLE_DEPTH, level, contact);
  out.pitch = tilt;
  return out;
}
