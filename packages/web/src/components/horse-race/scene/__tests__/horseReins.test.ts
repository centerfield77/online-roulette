import * as THREE from "three";
import { NECK_LENGTH, NECK_ROOT } from "../horseAnatomy";
import { Reins } from "../horseReins";

function makeRig() {
  const material = new THREE.MeshBasicMaterial();
  const reins = new Reins(material);
  const neck = new THREE.Group(), head = new THREE.Group();
  neck.position.set(...NECK_ROOT);
  neck.rotation.z = 0.62;
  head.position.x = NECK_LENGTH;
  head.rotation.z = -1.42;
  const hands = [new THREE.Vector3(0.81, 2, -0.124), new THREE.Vector3(0.81, 2, 0.124)] as const;
  const g = reins.mesh.geometry;
  const p = g.getAttribute("position"), uv = g.getAttribute("uv");
  // U measures the length of the strap from the bit. Use the centre of
  // the section to avoid confusing a change in twist with a change in sag.
  const centre = (u: number, side = 0) => {
    const bounds = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(uv.getX(i) - u) < 0.0001 && (!side || side * p.getZ(i) > 0)) {
        bounds.expandByPoint(v.fromBufferAttribute(p, i));
      }
    }
    expect(bounds.isEmpty()).toBe(false);
    return bounds.getCenter(v);
  };
  const pose = (turnLean = 0, runOut = 0) => {
    reins.pose(neck, head, hands, { phase: 0.57, speed: 17, turnLean, runOut });
    return hands.map((hand, k) => {
      const side = k * 2 - 1;
      return (centre(2, side).y + hand.y) / 2 - centre(2.61, side).y;
    });
  };
  return { hands, pose, centre, dispose: () => { g.dispose(); material.dispose(); } };
}

it("keeps the drawn rein taut while the opposite hand gives, even on the run-out", () => {
  const { hands: [left, right], pose, dispose } = makeRig();
  left.x = 0.68;
  right.x = 0.85;
  const [drawn, given] = pose();
  expect(drawn).toBeGreaterThan(0);
  expect(drawn).toBeLessThan(0.02);
  expect(given).toBeGreaterThan(drawn + 0.03);
  left.x = 0.85;
  right.x = 0.68;
  const [released, held] = pose(0, 1);
  expect(held).toBeLessThan(0.032);
  expect(released).toBeGreaterThan(held + 0.03);
  dispose();
});

it("takes up the inside rein as the bend reverses", () => {
  const { pose, dispose } = makeRig();
  const [left, right] = pose(0.14);
  expect(left - right).toBeGreaterThan(0.01);
  const [backLeft, backRight] = pose(-0.14);
  expect(backRight - backLeft).toBeGreaterThan(0.01);
  dispose();
});

it("carries the bridge inside both gloves and off the crest as the jockey sits up", () => {
  const { hands: [left, right], pose, centre, dispose } = makeRig();
  left.set(0.56, 2.21, -0.175);
  right.set(0.61, 2.23, 0.175);
  pose(0, 0.8);
  const from = centre(3.23), mid = centre(3.35), to = centre(3.47);
  expect(from.distanceTo(left)).toBeLessThan(0.03);
  expect(to.distanceTo(right)).toBeLessThan(0.03);
  expect(mid.z).toBeCloseTo(0, 4);
  expect(mid.y).toBeLessThan((from.y + to.y) / 2 - 0.01);
  expect(mid.y).toBeGreaterThan(2.20);
  dispose();
});
