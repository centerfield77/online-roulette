import { boundaryHouses } from "../courseBoundary";
import { courseHousingGeometry } from "../courseHousing";

it("keeps the actual roof edges, railings and aerials inside their reserved plots", () => {
  const geometry = courseHousingGeometry();
  const vertices = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  let next = 0;
  // The street is one mesh in plot order. Neighbouring plots are
  // disjoint, so each house must use one continuous run of vertices.
  for (const { x, z, radius } of boundaryHouses()) {
    const start = next;
    let minNormal = Infinity;
    while (next < vertices.count && Math.hypot(vertices.getX(next) - x, vertices.getZ(next) - z) <= radius) {
      minNormal = Math.min(minNormal, Math.hypot(normals.getX(next), normals.getY(next), normals.getZ(next)));
      next++;
    }
    expect(next).toBeGreaterThan(start);
    expect(minNormal).toBeCloseTo(1, 5);
  }
  expect(next).toBe(vertices.count);
  geometry.dispose();
});
