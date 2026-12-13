import { nearestCoursePoint } from "../../../../utils/trackPath";
import { boundaryHouses, boundaryPoles, streetPoles } from "../courseBoundary";
import { racePlantings } from "../infieldLayout";

it("keeps the buildings and power line behind the course and its start chutes", () => {
  const plots = boundaryHouses(), poles = boundaryPoles();
  expect(plots.length).toBeGreaterThan(0);
  expect(poles.length).toBeGreaterThan(0);
  for (const p of plots) {
    expect(nearestCoursePoint(p.x, p.z).clearance - p.radius).toBeGreaterThanOrEqual(30);
  }
  for (const p of poles) expect(nearestCoursePoint(p.x, p.z).clearance).toBeGreaterThanOrEqual(30);
});

it("keeps roof edges apart and trunks outside the residential plots", () => {
  const plots = boundaryHouses(), trees = racePlantings();
  plots.forEach((p, index) => {
    for (const other of plots.slice(index + 1)) {
      expect(Math.hypot(p.x - other.x, p.z - other.z)).toBeGreaterThanOrEqual(p.radius + other.radius);
    }
    expect(trees.some(t => Math.hypot(t.x - p.x, t.z - p.z) <= p.radius)).toBe(false);
  });
});

it("routes the lane cable between roofs and keeps the perimeter circuit continuous", () => {
  const houses = boundaryHouses(), poles = streetPoles(), front = boundaryPoles();
  for (let i = 1; i < front.length; i++) expect(front[i].s - front[i - 1].s).toBeLessThanOrEqual(32);
  expect(poles.filter(p => p.drop).length).toBeGreaterThan(5);
  let gap = Infinity;
  for (const [index, p] of poles.entries()) {
    expect(nearestCoursePoint(p.x, p.z).clearance).toBeGreaterThan(50);
    const drop = p.drop;
    if (drop) {
      expect(drop.y).toBeGreaterThan(4.3);
      expect(houses.some(h => Math.hypot(drop.x - h.x, drop.z - h.z) < h.radius)).toBe(true);
    }
    const q = poles[index + 1];
    if (!q) continue;
    const dx = q.x - p.x, dz = q.z - p.z;
    for (const h of houses) {
      const t = Math.max(0, Math.min(1, ((h.x - p.x) * dx + (h.z - p.z) * dz) / (dx * dx + dz * dz)));
      gap = Math.min(gap, Math.hypot(p.x + t * dx - h.x, p.z + t * dz - h.z) - h.radius);
    }
  }
  expect(gap).toBeGreaterThan(0.4);
});
