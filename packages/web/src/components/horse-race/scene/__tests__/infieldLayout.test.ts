import { planBroadcast } from "../../../../utils/raceCamera";
import { DIRT_HALF_WIDTH, FINISH_S, NAKAYAMA_DIRT, nearestCoursePoint, racePathFor } from "../../../../utils/trackPath";
import { infieldMap, mapArea, racePlantings, serviceBuildings, serviceOffset, vergeCoverOffset, vergeCoverRuns } from "../infieldLayout";

const trees = racePlantings();

it("grounds the covers beside the dirt rail without shading gaps or racing lanes", () => {
  const pixels = infieldMap([], { x: 0.4, y: 1, z: 0.3 });
  const shade = (s: number, offset: number) => {
    const { x, z } = NAKAYAMA_DIRT.pointAt(s, -DIRT_HALF_WIDTH - offset);
    const u = Math.floor((x - mapArea.x) * mapArea.scale);
    const v = Math.floor((z - mapArea.z) * mapArea.scale);
    return pixels[2 * (v * mapArea.width + u) + 1];
  };
  for (const [from, to] of vergeCoverRuns) {
    expect(shade((from + to) / 2, vergeCoverOffset)).toBeGreaterThan(160);
    expect(shade((from + to) / 2, 0)).toBe(0);
    expect(shade(to + 2, vergeCoverOffset)).toBe(0);
  }
});

it("keeps the service road inside the dirt loop and off the racing strip", () => {
  const pixels = infieldMap(trees, { x: -1, y: 1, z: -1 });
  const { width, scale } = mapArea;
  function road(s: number, offset: number) {
    const p = NAKAYAMA_DIRT.pointAt(s, offset);
    const col = Math.floor((p.x - mapArea.x) * scale);
    const row = Math.floor((p.z - mapArea.z) * scale);
    return pixels[2 * (row * width + col)];
  }
  for (let s = 0; s < NAKAYAMA_DIRT.circumference; s += 7) {
    expect(road(s, serviceOffset)).toBeGreaterThan(215);
    expect(road(s, 11.5)).toBe(0);
  }
});

it("keeps a root contact while projecting the canopy away from the sun", () => {
  const { width, x, z, scale } = mapArea;
  const pixels = infieldMap([{x: 220, z: 450, height: 12}], { x: 1, y: 1, z: 0 });
  function shade(px: number) {
    const col = Math.floor((px - x) * scale);
    const row = Math.floor((450 - z) * scale);
    return pixels[2 * (row * width + col) + 1];
  }
  expect(shade(220)).toBeGreaterThan(200);
  expect(shade(212)).toBeGreaterThan(130);
  expect(shade(228)).toBe(0);
});

it("grounds both eaves of the service buildings and leaves their loading bays clear", () => {
  const { width, x, z, scale } = mapArea;
  const pixels = infieldMap([], { x: 1, y: 1, z: 0 });
  for (const [cx, cz, span] of serviceBuildings) {
    const blocked = trees.some(tree => Math.abs(tree.x - cx) < span/2 + 1 && Math.abs(tree.z - cz) < 5);
    expect(blocked).toBe(false);
    for (const side of [-1, 1]) {
      const row = Math.floor((cz + side*4 - z) * scale);
      const col = Math.floor((cx - x) * scale);
      expect(pixels[(row * width + col) * 2 + 1]).toBeGreaterThan(180);
    }
  }
});

it("keeps trees clear of the low backstretch and bend cameras", () => {
  const foliage = trees.map(tree => ({
    ...tree, top: tree.height + Math.max(0, nearestCoursePoint(tree.x, tree.z).y),
  }));
  expect(foliage.length).toBeGreaterThan(0);
  for (const surface of ["turf", "dirt"] as const) {
    const path = racePathFor(surface, 1200);
    const { cuts } = planBroadcast(path, 1200);
    cuts.forEach(({ position: camera, from }, index) => {
      const end = cuts[index + 1]?.from ?? FINISH_S;
      for (let s = from - 18; s < end; s += 6) {
        for (const lateral of [-9, 0, 11]) {
          const horse = path.pointAt(s, lateral);
          const dx = horse.x - camera.x, dz = horse.z - camera.z;
          const blocker = foliage.find(tree => {
            const x = tree.x - camera.x, z = tree.z - camera.z;
            const t = (x * dx + z * dz) / (dx * dx + dz * dz);
            if (t <= 0 || t >= 1 || tree.top < camera.y + (horse.y + 1 - camera.y) * t) return false;
            return (x - dx * t) ** 2 + (z - dz * t) ** 2 < (tree.height * 0.65) ** 2;
          });
          expect(blocker).toBeUndefined();
        }
      }
    });
  }
});
