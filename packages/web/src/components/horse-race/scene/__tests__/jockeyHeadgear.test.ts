import * as THREE from "three";
import { goggleStud, helmetElastic } from "../jockeyHeadgear";

it("keeps the woven band joined across the peak and facing outwards", () => {
  const band = helmetElastic();
  const positions = band.getAttribute("position");
  const normal = band.getAttribute("normal");
  const point = new THREE.Vector3(), outward = new THREE.Vector3();
  let front = 0;
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i);
    if (point.x < 0.135 || Math.abs(point.z) > 0.001) continue;
    expect(outward.fromBufferAttribute(normal, i).x).toBeGreaterThan(0);
    front++;
  }
  expect(front).toBeGreaterThan(1);
  band.dispose();
});

it("keeps the goggle hardware in its own tint when batched", () => {
  const stud = goggleStud(0.006);
  const colours = stud.getAttribute("color");
  expect(colours.count).toBe(stud.getAttribute("position").count);
  expect(Math.min(...colours.array)).toBeGreaterThan(0);
  expect(Math.max(...colours.array)).toBeLessThan(1);
  stud.dispose();
});
