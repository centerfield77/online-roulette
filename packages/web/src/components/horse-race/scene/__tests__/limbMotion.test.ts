import { Group, Vector3 } from "three";
import { LimbMotion } from "../limbMotion";

it("脚を折りたたむときは前膝と蹄の逆向きの動きを描画の間隔で測る", () => {
  const motion = new LimbMotion();
  const root = new Group();
  root.rotation.y = Math.PI / 2;
  let step = 0;
  const horse = {
    root,
    getHoofPosition(index: number, sole: Vector3, joint?: Vector3) {
      joint?.set(0.4 + step, 0.7, index);
      return sole.set(0.5 - step, 0.03, index);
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
  expect(data[offset + 14]).toBeCloseTo(-0.1);
  step = 0.2;
  motion.pose(17, horse);
  motion.expose(18, false);
  expect(data[offset + 10]).toBe(0);
  expect(data[offset + 14]).toBe(0);
  motion.texture.dispose();
});
