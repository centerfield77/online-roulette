import { NAKAYAMA_OUTER, nearestCoursePoint } from "../../../utils/trackPath";

interface Plot {
  x: number;
  z: number;
  angle: number;
  width: number;
  depth: number;
  height: number;
  rise: number;
  shade: number;
  radius: number;
}

// Follow the street behind the trees on the long side. The plots have
// staggered frontages and ridges. A service lane separates the two rows.
let cached: readonly Plot[] | undefined;
export function boundaryHouses() {
  if (cached) return cached;
  let seed = 89927;
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const plots: Plot[] = [];
  for (const row of [0, 1]) {
    const offset = -60 - 22 * row;
    for (let s = 747; s < 1690; s += 10 + 6 * random()) {
      if (random() < 0.16) continue;
      const p = NAKAYAMA_OUTER.pointAt(s, offset + (random() - 0.5) * 5);
      const width = 6.2 + 3.5 * random(), depth = 7.3 + 4.7 * random();
      const radius = Math.hypot(width + 1.1, depth + 1.34) / 2;
      if (nearestCoursePoint(p.x, p.z).clearance < radius + 30) continue;
      if (plots.some(q => Math.hypot(q.x - p.x, q.z - p.z) < q.radius + radius)) continue;
      const angle = Math.atan2(-p.dirZ, p.dirX) + (random() - 0.5) * 0.34;
      plots.push({
        x: p.x, z: p.z, angle, width, depth, radius,
        height: (random() < 0.17 + 0.21 * row ? 8.1 : 5.7) + 1.25 * random(),
        rise: 1.3 + 1.14 * random(), shade: random(),
      });
    }
  }
  cached = plots;
  return cached;
}

// Pole centres on the residential side of the hedge. Their setbacks also
// keep the overhead service drop behind the broadcast tripods.
export function boundaryPoles() {
  const poles = [];
  for (let s = 748; s < 1670; s += 28.8) {
    const p = NAKAYAMA_OUTER.pointAt(s, -46);
    if (nearestCoursePoint(p.x, p.z).clearance < 30) continue;
    poles.push({ ...p, s, height: 9.4 + Math.sin(s * 0.27) * 0.46 });
  }
  return poles;
}
