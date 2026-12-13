import * as THREE from "three";
import { MAX_HORSES } from "@tainakanchu/roulette-core";
import type { CoursePath } from "../../../../utils/trackPath";
import { GroundContact } from "../groundContact";
import type { UpperBodyPose } from "../limbMotion";

const slope: CoursePath = {
  circumference: 1600,
  pointAt: (x, z = 0) => ({ x, y: x * 0.02, z, dirX: 1, dirZ: 0 }),
};

function runner(lift: number, pitch = 0, turn = 0) {
  const root = new THREE.Group();
  root.position.set(100, 2, 8);
  root.rotation.y = Math.PI / 2;
  return {
    root,
    getUpperBodyPose(pose: UpperBodyPose) {
      pose.chest.set(0.78, 1.58 + pitch, 0);
      pose.croup.set(-0.925, 1.635 - pitch, 0);
      pose.poll.set(1.34, 1.91 + pitch, turn);
      pose.muzzle.set(1.77, 1.44 + pitch, turn);
    },
    getHoofPosition(index: number, target: THREE.Vector3, joint?: THREE.Vector3) {
      const side = index % 2 === 0 ? 0.17 : -0.17;
      joint?.set(index < 2 ? 0.69 : -0.69, 0.60, side);
      return target.set(index < 2 ? 0.8 : -0.8, index === 0 ? 0 : lift, side);
    },
  };
}

it("places shadows under the planted hoof on a slope, fading as the other feet lift", () => {
  const contact = new GroundContact();
  contact.update([runner(0.12)], slope, [100], [8], false);
  const m = new THREE.Matrix4();
  contact.mesh.getMatrixAt(4, m);
  const sole = new THREE.Vector3().setFromMatrixPosition(m);
  expect(sole.x).toBeCloseTo(100.17);
  expect(sole.y).toBeCloseTo(2 + 0.02 * 0.8 + 0.008, 4);
  expect(sole.z).toBeCloseTo(7.2);
  const strength = contact.mesh.geometry.getAttribute("strength");
  expect(strength.getX(4)).toBeGreaterThan(strength.getX(6));
  const low = strength.getX(5);
  contact.update([runner(0.65)], slope, [100], [8], false);
  expect(strength.getX(5)).toBeLessThan(low);
  // Body, four cannons and the one remaining planted shoe.
  expect(contact.mesh.count).toBe(8);
  contact.dispose();
});

it("rolls a planted shadow onto the toe and loses the sharp core after takeoff", () => {
  const contact = new GroundContact();
  const root = new THREE.Group();
  const horse = {
    root, getUpperBodyPose: runner(0).getUpperBodyPose,
    getHoofPosition(index: number, target: THREE.Vector3, joint?: THREE.Vector3, axis?: THREE.Vector3) {
      joint?.set(0, 0.62, 0);
      const angle = index === 0 ? Math.atan(0.02) : -0.17;
      axis?.set(Math.cos(angle), Math.sin(angle), 0);
      return target.set(0, [0, 0.013, 0.12, 0.6][index], 0);
    },
  };
  contact.update([horse], slope, [0], [0], false);
  const flat = new THREE.Matrix4(), toe = new THREE.Matrix4(), lifted = new THREE.Matrix4();
  contact.mesh.getMatrixAt(4, flat);
  contact.mesh.getMatrixAt(6, toe);
  contact.mesh.getMatrixAt(8, lifted);
  expect(flat.elements[12]).toBe(0);
  expect(toe.elements[12]).toBeGreaterThan(0.02);
  expect(toe.elements[13]).toBeCloseTo(0.008 + toe.elements[12] * 0.02, 6);
  expect(toe.elements[0]).toBeLessThan(flat.elements[0]);
  expect(lifted.elements[12]).toBe(0);
  const strength = contact.mesh.geometry.getAttribute("strength");
  expect(strength.getX(6)).toBeGreaterThan(0.76);
  expect(strength.getX(8)).toBeLessThan(0.3);
  contact.dispose();
});

it("handles a full paddock without course coordinates and clears hidden runners", () => {
  const contact = new GroundContact();
  const horses = Array.from({ length: MAX_HORSES }, () => runner(0));
  contact.update(horses, slope, [], [], true);
  expect(contact.mesh.count).toBe(MAX_HORSES * 11);
  const foot = new THREE.Matrix4();
  contact.mesh.getMatrixAt(4, foot);
  expect(foot.elements[13]).toBeCloseTo(horses[0].root.position.y + 0.003, 4);
  expect(contact.mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
  horses.forEach(horse => { horse.root.visible = false; });
  contact.update(horses, slope, [], [], true);
  expect(contact.mesh.count).toBe(0);
  contact.dispose();
});

it("moves shade with a turning head and a rising shoulder without disturbing hoof pressure", () => {
  const contact = new GroundContact();
  const capture = (pitch: number, turn: number) => {
    contact.update([runner(0, pitch, turn)], slope, [100], [8], false);
    const strength = contact.mesh.geometry.getAttribute("strength");
    return Array.from({ length: contact.mesh.count }, (_, i) => {
      const matrix = new THREE.Matrix4();
      contact.mesh.getMatrixAt(i, matrix);
      return { strength: strength.getX(i), pose: matrix.elements };
    });
  };
  const level = capture(0, 0);
  const raised = capture(0.14, 0.16);
  expect(raised[0].strength).toBeGreaterThan(level[0].strength);
  expect(raised[1].strength).toBeLessThan(level[1].strength);
  expect(raised[2].pose[12] - level[2].pose[12]).toBeCloseTo(0.08, 4);
  expect(raised.slice(3)).toEqual(level.slice(3));
  for (const { pose, strength } of raised.slice(0, 3)) {
    expect(pose[13]).toBeCloseTo(2.008 + 0.02 * (8 - pose[14]), 5);
    expect(strength).toBeLessThan(0.49);
  }
  contact.dispose();
});
