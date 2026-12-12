import * as THREE from "three";
import { GroomGait } from "../paddockGait";

it("keeps the heel or toe grounded and the stance foot stationary through a full walk", () => {
  const gait = new GroomGait();
  const heel = new THREE.Vector3(), toe = new THREE.Vector3();
  let flat = 0, maxLift = 0, maxError = 0, maxSlide = 0;
  for (let i = 0; i < 200; i++) {
    const phase = i / 200;
    gait.pose(phase, 1, phase);
    for (const limb of [gait.left, gait.right]) {
      const foot = limb.shoe;
      heel.set(-0.064, -0.078, 0).applyQuaternion(foot.quaternion).add(foot.position);
      toe.set(0.187, -0.078, 0).applyQuaternion(foot.quaternion).add(foot.position);
      const contact = Math.min(heel.y, toe.y);
      maxError = Math.max(maxError, -contact, Math.abs(limb.shin.position.distanceTo(foot.position) - 0.426));
      maxLift = Math.max(maxLift, contact);
      if (limb === gait.left && phase > 0.15 && phase < 0.4) {
        const x = heel.x + 1.28 * phase;
        if (flat) maxSlide = Math.max(maxSlide, Math.abs(flat - x));
        flat = x;
      }
    }
  }
  expect(maxError).toBeLessThan(0.003);
  expect(maxLift).toBeGreaterThan(0.065);
  expect(maxSlide).toBeLessThan(0.001);
});

it("keeps both grips fixed to their gloves as the bit rises and the procession stops", () => {
  const gait = new GroomGait();
  const target = new THREE.Vector3();
  let stretch = 0, slip = 0;
  for (let i = 0; i < 200; i++) {
    const speed = i < 100 ? 1.52 : 0;
    gait.walk(speed / 60, speed, 1 / 60, 1.04, 3, 1.25 + 0.35 * Math.sin(i / 12));
    for (const arm of [gait.left, gait.right]) {
      target.set(0.071, 0, 0).applyQuaternion(arm.glove.quaternion).add(arm.glove.position);
      slip = Math.max(slip, target.distanceTo(arm === gait.left ? gait.slack : gait.grip));
      stretch = Math.max(stretch, Math.abs(arm.forearm.position.distanceTo(arm.glove.position) - 0.258));
    }
  }
  expect(slip).toBeLessThan(1e-6);
  expect(stretch).toBeLessThan(0.002);
  expect(gait.left.shoe.position.x).toBeCloseTo(0, 4);
  expect(gait.right.shoe.position.x).toBeCloseTo(0, 4);
});
