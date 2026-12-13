import { pavilionSpectators } from "../pavilionSpectators";
import { pavilion } from "../infieldLayout";
import { gestures } from "../spectatorMotion";

const ground = (x: number, z: number) => (x - z) * 0.001;
const { models, portraits } = pavilionSpectators(ground);
const crowd = [...portraits, ...models.map(v => ({ ...v, y: v.terraceY! }))];
const edge = pavilion.z - pavilion.depth / 2;

it("keeps the footing, shoulder clearance, roof exits and stair approaches clear", () => {
  let clearance = Infinity;
  for (const [i, { x, y, z }] of crowd.entries()) {
    const dx = Math.abs(x - pavilion.x);
    expect(dx).toBeLessThan(pavilion.width / 2);
    expect(z).toBeGreaterThan(119.5);
    if (z < edge - 2.33) {
      expect(y).toBe(ground(x, z));
      if (dx >= 35.2 && dx <= 47.2) expect(z).toBeLessThan(edge - 5.46);
    } else {
      expect(y).toBe(4.23);
      expect(z).toBeGreaterThan(edge - 1.87);
      expect(dx < 42.8 || dx > 47.2).toBe(true);
      for (const column of [14, 22, 30, 38, 46]) {
        expect(Math.hypot(dx - column, z - edge + 1.42)).toBeGreaterThan(0.46);
      }
    }
    for (let j = 0; j < i; j++) {
      clearance = Math.min(clearance, Math.hypot(x - crowd[j].x, z - crowd[j].z));
    }
  }
  expect(clearance).toBeGreaterThan(0.61);
});

it("mixes spectators who can follow the horses into both front rows, repeatably", () => {
  expect(pavilionSpectators(ground)).toEqual({ models, portraits });
  expect(models.length).toBeLessThan(90);
  for (const deck of [false, true]) {
    const front = models.filter(v => (v.terraceY === 4.23) === deck);
    expect(new Set(front.map(v => v.gesture))).toEqual(new Set(gestures));
    expect(front.every(v => v.infield && Math.cos(v.yaw) < -0.8 && v.throwAt > 100)).toBe(true);
  }
});
