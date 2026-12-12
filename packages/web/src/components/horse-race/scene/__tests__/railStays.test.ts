import * as THREE from "three";
import { NAKAYAMA_INNER } from "../../../../utils/trackPath";
import { createRailStay, railStayTransforms } from "../railStays";

it.each([
  { inner: true, top: 0.64, heel: -0.436, toe: -1.23 },
  { inner: false, top: 0.83, heel: 0, toe: -0.84 },
])("fits the rail stay to a sloping verge without pulling the top off its post (inner=$inner)", ({ inner, top, heel, toe }) => {
  const post = new THREE.Matrix4().makeRotationY(0.78)
    .scale(new THREE.Vector3(0.52, 1.08, 1)).setPosition(810, 2, 810);
  const base = new THREE.Vector3(0, 0, toe).applyMatrix4(post);
  const ground = (x: number, z: number) => 1.65 + 0.12 * (x - 810) - 0.09 * (z - 810);
  const original = post.clone();
  const [stay] = railStayTransforms(inner, [post], ground);
  const attach = new THREE.Vector3(0, top, heel);
  expect(attach.clone().applyMatrix4(stay).distanceTo(attach.applyMatrix4(post))).toBeLessThan(1e-6);
  expect(post.equals(original)).toBe(true);
  expect(new THREE.Vector3(0, 0, toe).applyMatrix4(stay).y).toBeCloseTo(ground(base.x, base.z), 6);
  const mesh = createRailStay(inner);
  const positions = mesh.getAttribute("position");
  const socket: number[] = [];
  for (let i = 0; i < positions.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(stay);
    if (Math.hypot(p.x - base.x, p.z - base.z) < 0.08) socket.push(p.y - ground(p.x, p.z));
  }
  expect(Math.min(...socket)).toBeLessThan(-0.05);
  expect(Math.max(...socket)).toBeGreaterThan(0.05);
  mesh.dispose();
});

it("leaves slivers and intersections free of diagonal braces", () => {
  const p = NAKAYAMA_INNER.pointAt(0);
  const crossing = new THREE.Matrix4().makeTranslation(p.x, p.y, p.z);
  const sliver = new THREE.Matrix4().makeScale(0.12, 1, 1).setPosition(810, 2, 810);
  expect(railStayTransforms(true, [crossing, sliver], () => 0)).toHaveLength(0);
});
