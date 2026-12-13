import * as THREE from "three";
import { spectatorGeometry } from "./paddockSpectators";
import type { Gesture } from "./spectatorMotion";

/** The trackside camera sees the face in profile as it pans past the post.
 * Move both the nose and its portrait sample down from the cheekbones,
 * recess the eye sockets, and round the transition from the chin to the ears. */
export function raceViewerShape(gesture: Gesture, detailed: boolean) {
  const geometry = spectatorGeometry(gesture, detailed, "race");
  const position = geometry.getAttribute("position");
  const surface = geometry.getAttribute("surface");
  const lift = geometry.getAttribute("lift");
  // The head is farther forward on a photographer or newspaper reader.
  // Use the crown of the ear as the local origin for its inner folds.
  let ear = -Infinity;
  for (let i = 0; i < position.count; i++) {
    if (surface.getW(i) === 0 && position.getY(i) > 1.51) ear = Math.max(ear, position.getZ(i));
  }
  for (let i = 0; i < position.count; i++) {
    if (surface.getW(i) === 0 && position.getY(i) > 1.51) {
      surface.setY(i, (position.getY(i) - 1.573) / 0.028);
      surface.setZ(i, (position.getZ(i) - ear + 0.017) / 0.017);
    }
    if (surface.getW(i) !== 3) continue;
    const side = Math.abs(surface.getX(i)), y = position.getY(i), front = surface.getZ(i);
    const face = THREE.MathUtils.smoothstep(front, 0.25, 0.75);
    const tip = face * (1 - THREE.MathUtils.smoothstep(side, 0.02, 0.33))
      * Math.max(0, 1 - Math.abs(y - 1.563) / 0.028);
    const eye = face * THREE.MathUtils.smoothstep(side, 0, 0.28) * (1 - THREE.MathUtils.smoothstep(side, 0.59, 0.91))
      * Math.max(0, 1 - Math.abs(y - 1.596) / 0.027);
    const jaw = (1 - front) * (1 - THREE.MathUtils.smoothstep(y, 1.49, 1.56));
    const lip = THREE.MathUtils.smoothstep(front, 0.65, 1) * Math.max(0, 1 - Math.abs(y - 1.524) / 0.019);
    const height = y + 0.007 * jaw - 0.008 * tip;
    position.setY(i, height);
    position.setZ(i, position.getZ(i) + (detailed ? 0.009 : 0.002) * tip + 0.006 * lip - 0.005 * eye - 0.002 * jaw);
    surface.setY(i, (1.595 - height) / 0.101);
  }
  // The sleeve changes orientation as hands clap or reach overhead. Bake
  // its second set of normals into the unused sleeve UVs instead of using
  // another shader attribute or recalculating every person's mesh on the CPU.
  const rest = position.clone();
  for (let i = 0; i < position.count; i++) {
    if (surface.getW(i) === 7) position.setXYZ(i,
      rest.getX(i) + lift.getX(i), rest.getY(i) + lift.getY(i), rest.getZ(i) + lift.getZ(i));
  }
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute("normal");
  for (let i = 0; i < position.count; i++) {
    if (surface.getW(i) === 7) surface.setXYZ(i, normal.getX(i), normal.getY(i), normal.getZ(i));
  }
  geometry.setAttribute("position", rest);
  geometry.computeVertexNormals();
  return geometry;
}
