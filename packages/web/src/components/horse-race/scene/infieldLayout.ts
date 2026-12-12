import { NAKAYAMA_DIRT, NAKAYAMA_OUTER, nearestCoursePoint } from "../../../utils/trackPath";

// The public infield lies behind the chase course. Keep the sightlines from
// the grandstand to the vision board, pond and finishing post clear.
export const pavilion = { x: 204, z: 139, width: 116, depth: 23 };
export const serviceOffset = 25.4;

interface Planting { x: number; z: number; height: number }
let cached: readonly Planting[] | undefined;
export function racePlantings() {
  if (cached) return cached;
  let seed = 621;
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const trees: Planting[] = [];
  // Leave a clear apron behind the longest infield camera (59 m) and
  // behind the outside cameras on the two bends.
  const plant = (x: number, z: number, height: number, apron: number) => {
    if (nearestCoursePoint(x, z).clearance > apron + height * 0.65) trees.push({ x, z, height });
  };
  // A belt of mixed heights hides the bare bases of the distant tree cards.
  // The clearings are deliberate, especially at the chute mouths.
  for (let s = 416; s < NAKAYAMA_OUTER.circumference - 94; s += 23 + 21 * random()) {
    const size = 3 + Math.floor(random() * 7);
    for (let j = 0; j < size; j++) {
      const p = NAKAYAMA_OUTER.pointAt(s + j * 4, -(61 + 23 * random()));
      plant(p.x, p.z, 5.6 + 8.5 * random(), 37);
    }
  }
  // Woods shelter the two ends of the infield terrace. The centre remains a
  // lawn with scattered groups of trees, not a continuous opaque backdrop.
  for (const [x, z, count, span] of [
    [-52, 146, 24, 31], [-14, 203, 12, 21], [27, 113, 10, 15],
    [92, 201, 9, 20], [120, 136, 10, 12], [189, 194, 11, 22],
    [278, 133, 9, 12], [309, 161, 21, 22], [362, 195, 14, 18],
  ]) {
    for (let j = 0; j < count; j++) {
      const a = random() * Math.PI * 2, d = Math.sqrt(random()) * span;
      plant(x + d * Math.cos(a), z + d * Math.sin(a), 3.8 + 7.7 * random(), 54);
    }
  }
  cached = trees;
  return trees;
}

export const mapArea = { x: -232, z: -8, width: 1536, height: 1024, scale: 2 };

/** A shared terrain lookup in half-metre cells. R encodes proximity to the
 * maintenance road, G the ground shade. Projecting both on the existing
 * terrain avoids floating strips and z fighting across Nakayama's slopes. */
export function infieldMap(trees: readonly Planting[]) {
  const { width, height, scale } = mapArea;
  const pixels = new Uint8Array(width * height * 2);
  function mark(x: number, z: number, radius: number, channel: number, strength: number) {
    const u = (x - mapArea.x) * scale - 0.5, v = (z - mapArea.z) * scale - 0.5;
    const r = radius * scale;
    for (let j = Math.max(1, Math.ceil(v - r)); j <= v + r && j < height - 1; j++) {
      for (let i = Math.max(1, Math.ceil(u - r)); i <= u + r && i < width - 1; i++) {
        const distance = Math.sqrt((i-u)**2 + (j-v)**2) / r;
        const k = 2 * (j * width + i) + channel;
        pixels[k] = Math.max(pixels[k], (1 - distance) * strength * 255);
      }
    }
  }
  const road = (x: number, z: number) => mark(x, z, 4, 0, 1);
  for (let s = 0; s < NAKAYAMA_DIRT.circumference; s += 0.46) {
    const {x,z} = NAKAYAMA_DIRT.pointAt(s, serviceOffset);
    road(x,z);
  }
  // Spurs between the two ends of the terrace and the infield vehicle loop.
  for (const x of [50, 288]) {
    for (let z = 60; z < 262; z += 0.45) road(x, z);
  }
  for (let x = 50; x <= 288; x += 0.45) {
    road(x, 117);
    road(x, 163);
  }
  for (const tree of trees) {
    mark(tree.x, tree.z, 0.67 * tree.height, 1, 0.81);
    mark(tree.x - 0.32 * tree.height, tree.z, tree.height * 0.7, 1, 0.55);
  }
  for (let x = pavilion.x - pavilion.width/2; x <= pavilion.x + pavilion.width/2; x += 2) {
    mark(x, pavilion.z - pavilion.depth/2, 7.5, 1, 0.81);
    mark(x, pavilion.z + pavilion.depth/2, 7.5, 1, 0.81);
  }
  return pixels;
}
