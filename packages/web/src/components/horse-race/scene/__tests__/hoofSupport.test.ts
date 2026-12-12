import { DIRT_CHUTE, FINISH_S } from "../../../../utils/trackPath";
import { hoof } from "../horseAnatomy";
import { gradeAt, supportHoof } from "../hoofSupport";

it("plants the actual hoof rim instead of rotating the toe into the ground at push-off", () => {
  const model = hoof();
  const vertices = model.getAttribute("position");
  const sample = { x: 0, y: 0, z: 0, dirX: 1, dirZ: 0 };
  const target = { ankleY: 0, pitch: 0 };
  const grades = [0, -0.02, 0.02, ...[0, 25, 78, 148].map(m =>
    gradeAt(DIRT_CHUTE, FINISH_S - 1200 + m, 7, sample))];
  for (const grade of grades) {
    for (const x of [-1.5, -0.6, 0.6, 1.5]) {
      for (const pitch of [-0.17, -0.10, 0, 0.06]) {
        const pose = supportHoof(x, 0, pitch, grade, target);
        const sin = Math.sin(pose.pitch), cos = Math.cos(pose.pitch);
        let lowest = Infinity;
        for (let i = 0; i < vertices.count; i++) {
          const vx = vertices.getX(i), vy = vertices.getY(i);
          const px = x + vx * cos - vy * sin;
          const py = pose.ankleY + vx * sin + vy * cos;
          lowest = Math.min(lowest, py - grade * px);
        }
        expect(lowest).toBeCloseTo(0, 6);
      }
    }
  }
  model.dispose();
});

it("leaves the airborne arc independent of the slope", () => {
  const airborne = (grade: number) => supportHoof(-0.8, 0.55, -0.92, grade, { ankleY: 0, pitch: 0 });
  expect(airborne(-0.02)).toEqual(airborne(0.02));
});
