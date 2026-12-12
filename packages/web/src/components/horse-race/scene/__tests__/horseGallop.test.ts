import { Vector3 } from "three";
import { gallopCadence, gallopElevation, gallopPhase, gallopPitch } from "../horseGait";
import { articulateHoof, GallopLeg, gallopStance } from "../horseGallop";
import { SOLE_DEPTH, supportHoof, TOE } from "../hoofSupport";

const speed = 17;
const cadence = gallopCadence(speed / 16, 211);
const tau = Math.PI * 2;

it("reconstructs the same stride at a replay cut, including a changing pace", () => {
  for (const seed of [1, 78, 12345]) {
    let phase = gallopPhase(0, 0, seed), distance = 0;
    for (let frame = 0; frame < 600; frame++) {
      const speed = Math.min(19, frame / 10);
      distance += speed / 60;
      phase += tau * gallopCadence(speed / 16, seed) / 60;
    }
    expect(gallopPhase(10, distance, seed)).toBeCloseTo(phase, 8);
  }
  // Previously identical: both the starting phase and cadence repeated every 77 seeds.
  expect(gallopCadence(1, 1)).not.toBe(gallopCadence(1, 78));
});

it("raises the forehand on the hind push and lifts the barrel in suspension", () => {
  expect(gallopPitch(0.15 * tau, 1)).toBeGreaterThan(0.06);
  expect(gallopPitch(0.58 * tau, 1)).toBeLessThan(-0.055);
  expect(gallopElevation(0.84 * tau, 1) - gallopElevation(0.34 * tau, 1)).toBeGreaterThan(0.1);
});

it.each([true, false])("locks the toe on a slope as the fetlock descends and rebounds (front = %s)", front => {
  const gait = new GallopLeg();
  const stance = gallopStance(front, speed);
  expect(stance).toBe(front ? 0.19 : 0.21);
  for (const grade of [-0.023, 0, 0.021]) {
    const sample = (fraction: number) => {
      const cycle = stance * fraction;
      gait.sample(front, true, cycle, speed, cadence, grade);
      const { x, y, z } = gait.target;
      const { ankleY, pitch } = supportHoof(x, y, z, grade, { ankleY: 0, pitch: 0 });
      const delta = articulateHoof(gait.flexion, new Vector3());
      const pastern = pitch + gait.flexion;
      const joint = ankleY - Math.sin(pastern) * delta.x - Math.cos(pastern) * delta.y;
      const toe = x + TOE * Math.cos(pitch) + SOLE_DEPTH * Math.sin(pitch);
      return { x: toe + cycle * speed / cadence, joint: joint - grade * x };
    };
    const land = sample(0);
    for (let i = 1; i <= 30; i++) expect(sample(i / 30).x).toBeCloseTo(land.x, 7);
    expect(sample(0.5).joint).toBeLessThan(land.joint - 0.04);
    expect(sample(1).joint).toBeGreaterThan(land.joint);
  }
});

it.each([true, false])("matches ground speed across release and touchdown (front = %s)", front => {
  const gait = new GallopLeg(), step = 1e-6;
  const point = (cycle: number) => {
    gait.sample(front, false, (cycle + 1) % 1, speed, cadence, 0);
    return gait.target.clone();
  };
  for (const time of [0, gallopStance(front, speed)]) {
    const a = point(time - step), b = point(time), c = point(time + step);
    const v0 = b.clone().sub(a).divideScalar(step);
    const v1 = c.clone().sub(b).divideScalar(step);
    expect(v1.distanceTo(v0)).toBeLessThan(0.004);
    expect(v1.x * cadence).toBeCloseTo(-speed, 2);
  }
  for (let i = 0; i < 200; i++) expect(point(i / 200).y).toBeGreaterThanOrEqual(0);
});
