import { distantBlocks } from "../neighborhood";

it("leaves clearance between distant rooflines, including the corners of adjoining streets", () => {
  const plots = distantBlocks();
  expect(plots.length).toBeGreaterThan(200);
  let gap = Infinity;
  plots.forEach((p, i) => {
    for (let j = 0; j < i; j++) {
      const q = plots[j];
      gap = Math.min(gap, Math.hypot(p.x - q.x, p.z - q.z) - p.radius - q.radius);
    }
    // The instanced facade shader rounds height / 3 to map full storeys.
    expect(Math.round(p.height / 3)).toBe(p.floors);
  });
  expect(gap).toBeGreaterThan(1);
});

it("varies the skyline above the results board without changing it between races", () => {
  const street = () => distantBlocks().filter(p => p.z >= 576 && p.x > 190 && p.x < 400 && p.floors > 2);
  const blocks = street();
  expect(street()).toEqual(blocks);
  expect(new Set(blocks.map(p => p.style)).size).toBeGreaterThanOrEqual(3);
  const heights = blocks.map(p => p.height);
  expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(6);
});
