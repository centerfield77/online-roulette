import { pavilion } from "./infieldLayout";
import { gestures, type RaceViewer } from "./spectatorMotion";

const edge = pavilion.z - pavilion.depth / 2;
const rows = [
  // Offset from the facade, depth variation, daylight and chance of an
  // articulated viewer. The last row on the lawn leaves a path to the stairs.
  { roof: true,  offset: -1.55, spread: 0.31, light: 0.95, active: 0.24 },
  { roof: true,  offset: -0.43, spread: 0.29, light: 0.78, active: 0 },
  { roof: true,  offset:  0.76, spread: 0.37, light: 0.63, active: 0 },
  { roof: false, offset: -7.34, spread: 0.53, light: 1.00, active: 0.44 },
  { roof: false, offset: -5.79, spread: 0.41, light: 0.89, active: 0 },
];

function clearOfStructure(x: number, z: number, roof: boolean) {
  const dx = Math.abs(x - pavilion.x);
  if (roof && dx > 42.8 && dx < 47.2) return false;
  if (!roof && dx > 35.2 && dx < 47.2 && z >= edge - 5.46) return false;
  // Pairs of columns frame the five bays under each tensile canopy.
  if (roof && dx > 13 && dx < 47 && Math.abs(z - edge + 1.42) < 0.52) {
    const nearest = 14 + 8 * Math.round((dx - 14) / 8);
    return Math.abs(dx - nearest) > 0.47;
  }
  return true;
}

/** Friends stand in small groups, sharing a sightline. Leave gaps between
 * groups and stagger shoulders within them, particularly on the open lawn. */
export function pavilionSpectators(groundAt: (x: number, z: number) => number) {
  let seed = 411;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const models: RaceViewer[] = [];
  const portraits: {
    x: number; y: number; z: number; height: number; width: number; yaw: number;
    exposure: number; phase: number; energy: number; tint: number; variant: number;
  }[] = [];
  const end = pavilion.x + pavilion.width / 2 - 0.4;
  for (const row of rows) {
    let x = pavilion.x - pavilion.width / 2 + 0.4 + random() * 1.9;
    const place = row.roof ? 0.64 : 0.73;
    while (x < end) {
      const count = 1 + Math.floor(random() * 5);
      const center = random() - 0.5;
      const angle = (random() - 0.3) * 0.45;
      for (let i = 0; i < count && x < end; i++, x += place + 0.27 * random()) {
        const z = edge + row.offset + (center + 0.91 * (random() - 0.5)) * row.spread;
        if (!clearOfStructure(x, z, row.roof)) continue;
        const y = row.roof ? 4.23 : groundAt(x, z);
        const phase = 2 * Math.PI * random(), energy = 0.17 + 0.82 * random();
        const yaw = Math.PI + angle + (random() - 0.5) * 0.44;
        if (random() < row.active) {
          let style = Math.floor(random() * gestures.length);
          if (models.at(-1)?.gesture === gestures[style]) style = (style + 1) % gestures.length;
          models.push({
            x, z, terraceY: y, infield: true, phase, energy, yaw,
            gesture: gestures[style], throwAt: 1000,
          });
        } else {
          const height = 0.96 + 0.18 * random();
          const exposure = row.light * (0.79 + 0.34 * random());
          portraits.push({ x, y, z, yaw, height, width: height * (0.89 + 0.24 * random()),
            phase, energy, exposure, tint: random(), variant: random() });
        }
      }
      x += 0.22 + (x > pavilion.x ? 1.25 : 2.05) * random() ** 2;
    }
  }
  return { models, portraits };
}
