import * as THREE from "three";
import { HorseMane } from "../horseMane";

// The hair map runs from root (v = 1) to tip (v = 0).
function sample(mesh: THREE.Mesh, v: number) {
  const uv = mesh.geometry.getAttribute("uv");
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < uv.count; i++) {
    if (uv.getY(i) === v) points.push(mesh.getVertexPosition(i, new THREE.Vector3()));
  }
  return points;
}

function maxMotion(a: THREE.Vector3[], b: THREE.Vector3[]) {
  return Math.max(...a.map((p, i) => p.distanceTo(b[i])));
}

it.each(["crest", "forelock"] as const)("pins %s roots while the tips lift and move with the stride", part => {
  const mane = new HorseMane(47, new THREE.MeshPhysicalMaterial());
  const mesh = mane[part];
  const roots = sample(mesh, 1);
  const tips = (speed: number, phase: number) => {
    mane.update(0, speed, phase, 0, true);
    return sample(mesh, 0);
  };
  const rest = tips(0, 0);
  const walk = maxMotion(tips(1.5, 0), tips(1.5, Math.PI / 2));
  const run = tips(18, 0);
  const stride = maxMotion(run, tips(18, Math.PI));
  expect(walk).toBeGreaterThan(0.005);
  expect(stride).toBeGreaterThan(2 * walk);
  const mean = (points: THREE.Vector3[]) => points.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(points.length);
  const lift = mean(run).sub(mean(rest));
  expect(lift.x).toBeLessThan(0);
  expect(lift.y).toBeGreaterThan(0);
  mane.setWind(new THREE.Vector3(0, 0, 6), 0);
  const crosswind = mean(tips(18, 0)).sub(mean(run));
  expect(crosswind.z).toBeGreaterThan(0.01);
  expect(maxMotion(roots, sample(mesh, 1))).toBe(0);
  mane.setWind(new THREE.Vector3(), 0);
  expect(maxMotion(rest, tips(0, 0))).toBe(0);
});

it("repeats the same locks for each runner in replays", () => {
  const material = new THREE.MeshPhysicalMaterial();
  const tips = (seed: number) => sample(new HorseMane(seed, material).crest, 0);
  expect(maxMotion(tips(42), tips(42))).toBe(0);
  expect(maxMotion(tips(42), tips(43))).toBeGreaterThan(0.01);
});

it("does not replay previous strides as speed changes after a long walk", () => {
  const mane = new HorseMane(42, new THREE.MeshPhysicalMaterial());
  mane.update(0, 4, 1200, 360, true);
  const before = sample(mane.crest, 0);
  mane.update(1 / 60, 4.03, 1200.1, 360 + 1 / 60, false);
  expect(maxMotion(before, sample(mane.crest, 0))).toBeLessThan(0.01);
});
