import { nearestCoursePoint } from "../../../../utils/trackPath";
import { boundaryHouses, boundaryPoles } from "../courseBoundary";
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
