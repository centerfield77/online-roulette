import { EYE, headShape, headSurface } from "../horseAnatomy";
import { blinkerCups, raceGear } from "../raceGear";

it("keeps the same gear for signed and unsigned seeds and varies the hood separately from the wraps", () => {
  const combinations = new Set<string>();
  for (const high of [0, 0x80000000]) {
    for (let wrap = 0; wrap < 11; wrap++) {
      for (let hood = 0; hood < 7; hood++) {
        const seed = high | (wrap << 23) | (hood << 13);
        const gear = raceGear(seed);
        expect(raceGear(seed >>> 0)).toEqual(gear);
        combinations.add(JSON.stringify(gear));
      }
    }
  }
  expect(combinations.size).toBe(8);
});

it.each([0, 1442007589, 0xffffffff])("fits both guards to the brow without covering the eyes or forward view (%i)", seed => {
  const head = headShape(seed), face = headSurface(head);
  const geometry = blinkerCups(face);
  const p = geometry.getAttribute("position"), n = geometry.getAttribute("normal");
  const c = Math.cos(EYE.angle), s = Math.sin(EYE.angle);
  let opening = Infinity, rear = 0, front = 0, symmetryError = 0, minDepth = Infinity;
  for (let i = 0; i < p.count / 2; i++) {
    const j = i + p.count / 2;
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const u = (x - EYE.x) * c + (y - EYE.y) * s;
    const v = (y - EYE.y) * c - (x - EYE.x) * s;
    opening = Math.min(opening, Math.hypot(u / 0.035, v / 0.019));
    symmetryError = Math.max(symmetryError, Math.hypot(x - p.getX(j), y - p.getY(j), z + p.getZ(j)));
    const depth = -z - face.flank(x, y);
    minDepth = Math.min(minDepth, depth);
    if (u < -0.035) rear = Math.max(rear, depth);
    if (u > 0.035) front = Math.max(front, depth);
  }
  expect(symmetryError).toBeLessThan(1e-6);
  expect(opening).toBeGreaterThan(1.5);
  expect(minDepth).toBeGreaterThan(-0.003);
  expect(rear).toBeGreaterThan(0.040);
  expect(front).toBeLessThan(0.012);
  expect(n.array.every(Number.isFinite)).toBe(true);
  geometry.dispose();
  head.dispose();
});
