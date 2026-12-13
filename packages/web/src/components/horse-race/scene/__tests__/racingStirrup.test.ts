import * as THREE from "three";
import { racingStirrup } from "../racingStirrup";
import { STIRRUP_TREAD } from "../jockeyPose";

it("靴底と踏み面を同じ位置に置き、左右の枝と革を通す輪に隙間を残さない", () => {
  const { x, y, z } = STIRRUP_TREAD;
  const undo = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.035, 0.28, "YXZ")).invert();
  const parts = racingStirrup();
  for (const g of Object.values(parts)) {
    g.translate(-x, -y, -z).applyQuaternion(undo);
    g.computeBoundingBox();
    expect(g.getIndex()).not.toBeNull();
    expect(Object.keys(g.attributes).sort()).toEqual(["normal", "position", "uv"]);
  }
  const tread = parts.tread.boundingBox!;
  expect(tread.max.y).toBeCloseTo(0, 5);
  expect(tread.min.z).toBeLessThan(-0.05);
  expect(tread.max.z).toBeGreaterThan(0.05);
  const arch = parts.branches.boundingBox!;
  expect(arch.min.y).toBeLessThan(tread.max.y);
  expect(arch.max.y).toBeGreaterThan(parts.eye.boundingBox!.min.y);
  // Both sides of the iron should clear the 100mm wide boot sole.
  const p = parts.branches.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < 0.024) expect(Math.abs(p.getZ(i))).toBeGreaterThan(0.050);
  }
  const strap = parts.strap.boundingBox!;
  expect(strap.min.y).toBeGreaterThan(arch.max.y);
  expect(strap.min.y).toBeLessThan(parts.eye.boundingBox!.max.y);
  expect(strap.min.z).toBeLessThan(-0.18);
  expect(strap.max.z).toBeGreaterThan(0);
  Object.values(parts).forEach(g => g.dispose());
});
