import { packPositions } from "../broadcastGraphics";

it.each([2, 8, 18])("keeps %i numbers ordered and readable on tight and wide pictures", count => {
  for (const width of [234, 450]) {
    for (const spread of [0, 0.1, 1, 300]) {
      for (const lanes of [1, 4, count]) {
        const field = Array.from({ length: count }, (_, i) => ({
          meters: 1200 - spread * i, lane: (i * 7) % lanes,
        }));
        const marks = packPositions(field, width, 68);
        expect(marks).toHaveLength(count);
        for (const [i, { x, y, radius }] of marks.entries()) {
          expect(x >= radius && x <= width - radius && y >= radius && y <= 68 - radius).toBe(true);
          for (const other of marks.slice(0, i)) {
            expect(x <= other.x && Math.hypot(x - other.x, y - other.y) > radius + other.radius).toBe(true);
          }
        }
      }
    }
  }
});

it("puts the inside runner above the rest, including a level break", () => {
  const pack = packPositions([{ meters: 0, lane: -2 }, { meters: 0, lane: 4 }], 360, 68);
  expect(pack[0].x).toEqual(pack[1].x);
  expect(pack[0].y).toBeGreaterThan(pack[1].y);
  expect(packPositions([], 200, 68)).toEqual([]);
});
