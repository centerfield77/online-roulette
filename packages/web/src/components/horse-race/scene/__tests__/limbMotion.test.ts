import { Group } from "three";
import { MAX_HORSES } from "@tainakanchu/roulette-core";
import { LimbMotion, type LegPose, type UpperBodyPose } from "../limbMotion";

it("脚を折りたたむときは前膝と蹄の逆向きの動きを描画の間隔で測る", () => {
  const motion = new LimbMotion();
  const root = new Group();
  root.rotation.y = Math.PI / 2;
  let step = 0;
  const horse = {
    root,
    getUpperBodyPose(pose: UpperBodyPose) {
      pose.muzzle.set(2 + step, 2, 0);
      pose.hips.set(0, 2 + step, 0);
      pose.helmet.set(0.7, 2.5, 0);
      pose.switchEnd.set(-2, 1.4, -step);
    },
    getLegPose(index: number, { sole, joint, fetlock, root }: LegPose) {
      joint.set(0.4 + step, 0.7, index);
      sole.set(0.5 - step, 0.03, index);
      fetlock.set(0.51 - step * 0.45, 0.17 + step, index);
      root.set(0.57 + step * 0.2, 1.25, index);
    },
  };
  const data = motion.texture.image.data;
  const offset = (17 * 4 + 3) * 16;
  motion.pose(17, horse);
  motion.expose(18, false);
  expect(data[offset]).toBeCloseTo(3);
  expect(data[offset + 10]).toBe(0);
  step = 0.05;
  motion.pose(17, horse);
  step = 0.1;
  motion.pose(17, horse);
  motion.expose(18, true);
  expect(data[offset + 10]).toBeCloseTo(0.1);
  expect(data[offset + 13]).toBeCloseTo(0.1);
  expect(data[offset + 14]).toBeCloseTo(0.045);
  const extra = MAX_HORSES * 4 * 16 + offset;
  expect(data[extra + 10]).toBeCloseTo(-0.1);
  expect(data[extra + 14]).toBeCloseTo(-0.02);
  const upper = (2 * MAX_HORSES + 17) * 4 * 16;
  expect(data[upper + 16 + 14]).toBeCloseTo(-0.1);
  expect(data[upper + 32 + 9]).toBeCloseTo(0.1);
  expect(data[upper + 32 + 13]).toBeCloseTo(0);
  expect(data[upper + 48 + 12]).toBeCloseTo(-0.1);
  step = 0.2;
  motion.pose(17, horse);
  motion.expose(18, false);
  expect(data[offset + 10]).toBe(0);
  expect(data[offset + 14]).toBe(0);
  expect([...data.slice(extra + 8, extra + 16)]).toEqual(Array(8).fill(0));
  for (let i = 0; i < 4; ++i) {
    const start = upper + 16 * i + 8;
    expect([...data.slice(start, start + 8)]).toEqual(Array(8).fill(0));
  }
  motion.texture.dispose();
});
