import { planBroadcast } from "../../../../utils/raceCamera";
import { FINISH_S, NAKAYAMA_INNER, racePathFor } from "../../../../utils/trackPath";
import { maintenanceParking } from "../courseExtras";
import { serviceSpurs } from "../infieldLayout";

// No texture or GLTF loader is needed to check the fixed parking sites.
jest.mock("../environment", () => ({ TRACK_HALF_WIDTH: jest.requireActual("../../../../utils/trackPath").TURF_HALF_WIDTH }));
jest.mock("../models", () => ({}));
jest.mock("../courseProps", () => ({}));
jest.mock("../gateCrew", () => ({}));
jest.mock("../horseTransport", () => ({}));
jest.mock("../paddockFlowers", () => ({}));
jest.mock("../coursePlanting", () => ({}));

const vehicles = maintenanceParking.map(({ node, x, z }) => ({
  ...NAKAYAMA_INNER.pointAt(x, z),
  // Half-diagonal of the bounds in course-extras.glb, including the harrow.
  radius: node === "HarrowTractor" ? Math.hypot(4.55, 3.3) : Math.hypot(4.52, 1.86),
}));

it("整備車両が管理道路にはみ出さず、互いに重ならない", () => {
  const [tractor, truck] = vehicles;
  expect(Math.hypot(tractor.x - truck.x, tractor.z - truck.z)).toBeGreaterThan(tractor.radius + truck.radius);
  for (const { x, z } of vehicles) {
    expect(x - serviceSpurs[1]).toBeGreaterThan(2.4 + 3.3);
    expect(117 - z).toBeGreaterThan(2.4 + 4.55);
  }
});

it.each(["dirt", "turf"] as const)("%sの中継と入線後の追走で整備車両が馬を遮らない", surface => {
  for (const meters of [1200, 1800, 2400, 3200]) {
    const path = racePathFor(surface, meters);
    const { cuts, winner } = planBroadcast(path, meters);
    const shots = [...cuts, winner];
    for (const [i, cut] of shots.entries()) {
      const camera = cut.position;
      const end = shots[i + 1]?.from ?? FINISH_S + 72;
      let margin = Infinity;
      for (let s = cut.from - 18; s < end; s += 3) {
        for (const lane of [-9, 0, 10]) {
          const horse = path.pointAt(s, lane);
          const dx = horse.x - camera.x, dz = horse.z - camera.z;
          for (const vehicle of vehicles) {
            const x = vehicle.x - camera.x, z = vehicle.z - camera.z;
            const t = Math.max(0, Math.min(1, (dx * x + dz * z) / (dx * dx + dz * dz)));
            margin = Math.min(margin, Math.hypot(x - t * dx, z - t * dz) - vehicle.radius);
          }
        }
      }
      expect(margin).toBeGreaterThan(0);
    }
  }
});
