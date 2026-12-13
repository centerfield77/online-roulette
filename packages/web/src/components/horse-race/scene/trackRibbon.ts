import * as THREE from "three";
import { DIRT_CHUTE, DIRT_HALF_WIDTH, DIRT_1200_TURF_END, dirtEntryAt, NAKAYAMA_INNER, type CourseSection } from "../../../utils/trackPath";

/** One pair of light and dark mowing passes, in metres. */
export const TURF_STRIPE_PERIOD = 16;

/** The grass runs flush to the verge. Only the built-up sand has a raised edge. */
export const vergeDrop = (section: CourseSection) => section.surface === "turf" ? 0 : 0.045;

// The turf loops are up to 45 cm higher than the tangent start. The sand
// bend also overlaps it by up to 1 cm just before the merge. Lower those
// layers locally and meet the regular sand oval at the end of the chute.
function crossingHeight(x: number, y: number, z: number) {
  const { merge, mergeS, length } = DIRT_CHUTE;
  const dx = x - merge.x, dz = z - merge.z;
  const along = dx * merge.dirX + dz * merge.dirZ;
  const across = Math.abs(-dx * merge.dirZ + dz * merge.dirX);
  if (along < -length || along > 0 || across >= DIRT_HALF_WIDTH + 7) return y;
  const separation = 0.055 * THREE.MathUtils.smoothstep(-along, 0, 12);
  const level = DIRT_CHUTE.pointAt(mergeS + along).y - separation;
  const shoulder = THREE.MathUtils.smoothstep(across - DIRT_HALF_WIDTH, 3, 7);
  return THREE.MathUtils.lerp(Math.min(y, level), y, shoulder);
}

export function createTrackRibbon(
  section: CourseSection,
  verge: boolean,
  terrainHeightAt: (x: number, z: number) => number,
) {
  const { start, end, path, halfWidth } = section;
  const length = end - start;
  const width = halfWidth + (verge ? 3 : 0);
  const canCross = path !== DIRT_CHUTE;
  // Keep the crossing tessellation fine enough that no triangle spans an
  // entire lane and pokes through the other track between its vertices.
  const turfVerge = verge && section.surface === "turf";
  const rows = turfVerge ? 1 : canCross ? 8 : (verge ? 2 : 1);
  const drop = verge ? vergeDrop(section) : 0;
  const segments = Math.ceil(length / 2);
  const geometry = new THREE.PlaneGeometry(length, width * 2, segments, rows + (verge ? 2 : 0));
  if (turfVerge) {
    // Only draw the two shoulder strips. The centre is already covered
    // by the running surface, now meeting the verge at the same height.
    const indices = geometry.getIndex()!.array;
    const rowSize = 6 * segments;
    indices.copyWithin(rowSize, 2 * rowSize);
    geometry.setIndex(new THREE.BufferAttribute(indices.subarray(0, 2 * rowSize), 1));
  }
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(start + length / 2, 0, 0);
  const positions = geometry.attributes.position;
  const racing = new THREE.Float32BufferAttribute(positions.count * 4, 4);
  const scratch = { x: 0, y: 0, z: 0, dirX: 1, dirZ: 0 };
  const crossing: { index: number; original: number; lowered: number }[] = [];
  for (let i = 0; i < positions.count; i++) {
    let s = positions.getX(i);
    const row = Math.floor(i / (segments + 1)) - (verge ? 1 : 0);
    const edge = row < 0 || row > rows;
    const lateral = edge ? (row < 0 ? -width : width) : (2 * row / rows - 1) * halfWidth;
    // Shear both adjoining edges by exactly the same amount. Sample
    // elevation *after* the shear so the hoof stays on the downhill grade.
    if (path === DIRT_CHUTE) {
      const weight = 1 - THREE.MathUtils.smoothstep(Math.abs(s - DIRT_1200_TURF_END), 0, 18);
      s += (dirtEntryAt(lateral) - DIRT_1200_TURF_END) * weight;
    }
    const p = path.pointAt(s, lateral, scratch);
    const y = edge ? terrainHeightAt(p.x, p.z) - 0.015 : p.y - drop;
    positions.setXYZ(i, p.x, y, p.z);
    if (verge) {
      // Match the spacing of courseRails. Values beyond [0,1] in V are
      // metres outside the running surface. Ordinary terrain remains
      // entirely inside [0,1] and can share the same ground material.
      const station = (s - start) / length * Math.ceil(length / 3);
      const v = edge ? (row < 0 ? -3 : 4) : row / rows;
      geometry.attributes.uv.setXY(i, station, v);
    } else {
      geometry.attributes.uv.setX(i, (s - NAKAYAMA_INNER.straightStart) / TURF_STRIPE_PERIOD);
    }
    racing.setXYZW(i, s, lateral, p.dirX, p.dirZ);
    if (canCross) {
      const lowered = crossingHeight(p.x, y, p.z);
      if (lowered < y) crossing.push({ index: i, original: y, lowered });
    }
  }
  geometry.setAttribute("raceCoord", racing);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  function setDirtStart(active: boolean) {
    if (!crossing.length) return;
    for (const p of crossing) positions.setY(p.index, active ? p.lowered : p.original);
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  return { geometry, setDirtStart };
}
