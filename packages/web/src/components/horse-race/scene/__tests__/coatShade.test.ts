import * as THREE from "three";
import { CoatShade } from "../coatShade";
import { JockeyArticulation } from "../jockeyPose";

it("tracks the actual horse-local limbs after a cut and keeps each horse independent", () => {
  const rider = new JockeyArticulation(new THREE.Group(), 77);
  const other = new JockeyArticulation(new THREE.Group(), 82);
  const shade = new CoatShade(), second = new CoatShade();
  expect(shade.uMounted.value).toBe(false);
  shade.bind(rider.sides);
  second.bind(other.sides);
  expect(shade.uMounted.value).toBe(true);
  const fixed = second.uRider.value.map(v => v.clone());
  const sample = (phase: number) => {
    rider.pose({ phase, speed: 16, effort: 1, bodyLift: -0.03, bodyPitch: 0.015, neckPitch: 0.52 });
    const joints = shade.uRider.value;
    expect(joints).toHaveLength(12);
    for (const [i, { hip, knee, ankle, shoulder, elbow, grip }] of rider.sides.entries()) {
      expect(joints.slice(6 * i, 6 * (i + 1))).toEqual(
        [hip, knee, ankle, shoulder, elbow, grip].map(bone => bone.position));
    }
    return joints.map(point => point.clone());
  };
  const reaching = sample(1.68);
  expect(sample(4.07)[5].distanceTo(reaching[5])).toBeGreaterThan(0.005);
  expect(sample(1.68)).toEqual(reaching);
  expect(second.uRider.value).toEqual(fixed);
});
