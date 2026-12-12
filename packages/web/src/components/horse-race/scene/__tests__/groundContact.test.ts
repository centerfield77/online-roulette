import * as THREE from "three";
import { MAX_HORSES } from "@tainakanchu/roulette-core";
import type { CoursePath } from "../../../../utils/trackPath";
import { GroundContact } from "../groundContact";

const slope: CoursePath = {
  circumference: 1600,
  pointAt: (x, z = 0) => ({ x, y: x * 0.02, z, dirX: 1, dirZ: 0 }),
};

function runner(lift: number) {
  const root = new THREE.Group();
  root.position.set(100, 2, 8);
  root.rotation.y = Math.PI / 2;
  return {
    root,
    getHoofPosition: (index: number, target: THREE.Vector3) =>
      target.set(index < 2 ? 0.8 : -0.8, index === 0 ? 0 : lift, index % 2 === 0 ? 0.17 : -0.17),
  };
}

it("places shadows under the planted hoof on a slope, fading as the other feet lift", () => {
  const contact = new GroundContact();
  contact.update([runner(0.12)], slope, [100], [8], false);
  const m = new THREE.Matrix4();
  contact.mesh.getMatrixAt(1, m);
  const sole = new THREE.Vector3().setFromMatrixPosition(m);
  expect(sole.x).toBeCloseTo(100.17);
  expect(sole.y).toBeCloseTo(2 + 0.02 * 0.8 + 0.008, 4);
  expect(sole.z).toBeCloseTo(7.2);
  const strength = contact.mesh.geometry.getAttribute("strength");
  expect(strength.getX(1)).toBeGreaterThan(strength.getX(2));
  contact.update([runner(0.65)], slope, [100], [8], false);
  expect(contact.mesh.count).toBe(2);
  contact.dispose();
});

it("handles a full paddock without course coordinates and clears hidden runners", () => {
  const contact = new GroundContact();
  const horses = Array.from({ length: MAX_HORSES }, () => runner(0));
  contact.update(horses, slope, [], [], true);
  expect(contact.mesh.count).toBe(MAX_HORSES * 5);
  const foot = new THREE.Matrix4();
  contact.mesh.getMatrixAt(1, foot);
  expect(foot.elements[13]).toBeCloseTo(horses[0].root.position.y + 0.003, 4);
  expect(contact.mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
  horses.forEach(horse => { horse.root.visible = false; });
  contact.update(horses, slope, [], [], true);
  expect(contact.mesh.count).toBe(0);
  contact.dispose();
});
