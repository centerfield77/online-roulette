import * as THREE from "three";
import { HoofKickback } from "../hoofKickback";

const kickback = () => new HoofKickback(new THREE.Vector3(1, 1, 0));

it("leaves an impression at the kick after the airborne material settles, then recycles it", () => {
  const fx = kickback();
  fx.setStyle("dirt", 0);
  fx.emit(2, 1.9, -4, 17, 0, 1);
  const print = fx.points.getObjectByName("hoof-impressions") as THREE.Mesh<THREE.InstancedBufferGeometry>;
  const launch = print.geometry.getAttribute("launch");
  expect(print.geometry.instanceCount).toBe(1);
  expect(launch.getX(0)).toBeCloseTo(2, 1);
  expect(launch.getY(0)).toBeCloseTo(1.9, 1);
  expect(launch.getZ(0)).toBe(-4);
  fx.update(2);
  expect(fx.points.children.filter(mesh => mesh.visible)).toEqual([print]);
  fx.update(2);
  expect(print.visible).toBe(false);
  expect(print.geometry.instanceCount).toBe(0);
  fx.dispose();
});

it("uses the actual surface on a turf start and clears all traces on replays and course changes", () => {
  const fx = kickback();
  fx.setStyle("dirt", 1);
  fx.emit(0, 0, 0, 15, 1, 0, "turf");
  const active = () => fx.points.children.filter(mesh => mesh.visible);
  expect(active()).toHaveLength(2); // grass and a print, no sand plume
  fx.emit(1, 0, 0, 15, 1, 0);
  expect(active()).toHaveLength(3);
  fx.reset();
  expect(active()).toHaveLength(0);
  fx.emit(1, 0, 0, 15, 1, 0);
  fx.setStyle("turf", 0);
  expect(active()).toHaveLength(0);
  fx.dispose();
});
