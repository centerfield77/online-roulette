import * as THREE from "three";
import { chaseOffset, chaseRailAt, chaseShrubs, infieldMap, mapArea, serviceOffset, serviceSpurs } from "../infieldLayout";
import { createPondBank, shoreRadius } from "../pondBank";
import { createCourseUniforms } from "../surfaceCommon";
import { NAKAYAMA_DIRT } from "../../../../utils/trackPath";

it("keeps the wet bank inside the water disc and beds the outside into the sloping ground", () => {
  const pond = { x: 117, z: 90.5, radiusX: 55, radiusZ: 16 };
  const ground = (x: number, z: number) => 0.001 * x - 0.003 * z;
  const bank = createPondBank(pond, ground, createCourseUniforms(new THREE.Vector3(1, 1, 0)));
  const { position, normal } = bank.geometry.attributes;
  const minRadius = Math.cos(Math.PI / 128); // Water disc chord midpoints
  for (let i = 0; i < 320; ++i) {
    const angle = i * Math.PI * 2 / 320;
    const r = shoreRadius(angle);
    expect(r).toBeLessThan(minRadius);
    const start = i * 8;
    expect(position.getY(start)).toBeLessThan(0.02);
    expect(position.getY(start + 1)).toBeGreaterThan(0.02);
    expect(position.getY(start + 5)).toBeGreaterThan(0.3);
    expect(normal.getY(start + 5)).toBeGreaterThan(0);
    const end = start + 7;
    const x = position.getX(end), z = position.getZ(end);
    expect(position.getY(end)).toBeLessThan(ground(x, z));
    expect(Math.hypot((x - pond.x) / pond.radiusX, (z - pond.z) / pond.radiusZ)).toBeGreaterThan(1);
  }
  expect(bank.geometry.index!.count / 3).toBeLessThan(30000);
  expect(normal.array.every(Number.isFinite)).toBe(true);
  bank.geometry.dispose();
  bank.material.dispose();
});

it("keeps the vehicle entrances clear and shades the clipped shrubs at their actual roots", () => {
  const pixels = infieldMap([], { x: 0.4, y: 1, z: 0.3 });
  for (const {x, z, radius} of chaseShrubs) {
    const col = Math.floor((x - mapArea.x) * mapArea.scale);
    const row = Math.floor((z - mapArea.z) * mapArea.scale);
    const offset = (row * mapArea.width + col) * 2;
    expect(pixels[offset]).toBe(0);
    expect(pixels[offset + 1]).toBeGreaterThan(170);
    const p = NAKAYAMA_DIRT.pointAt(x, serviceOffset);
    expect(z - p.z - radius).toBeGreaterThan(4);
  }
  for (let s = 4; s < 320; s += 4) {
    if (!chaseRailAt(s)) continue;
    const p = NAKAYAMA_DIRT.pointAt(s, chaseOffset);
    for (const spur of serviceSpurs) expect(Math.abs(p.x - spur)).toBeGreaterThan(3.5);
  }
});
