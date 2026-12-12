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

it("separates suspended dust from the low spray and suppresses the haze on a wet or slow track", () => {
  const fx = kickback();
  const cloud = fx.points.getObjectByName("sand-plume") as THREE.Mesh<THREE.InstancedBufferGeometry>;
  const velocity = cloud.geometry.getAttribute("velocity");
  const particle = cloud.geometry.getAttribute("particle");
  fx.setStyle("dirt", 0);
  fx.emit(0, 0, 0, 17, 1, 0);
  expect(cloud.geometry.instanceCount).toBe(2);
  // The broad, thin veil follows the denser spray upward and lasts longer.
  expect(velocity.getW(1)).toBeGreaterThan(1.5);
  expect(velocity.getW(0)).toBeLessThan(0.8);
  expect(velocity.getX(1)).toBeGreaterThan(velocity.getX(0));
  expect(velocity.getX(1)).toBeLessThan(0);
  expect(particle.getY(1)).toBeGreaterThan(particle.getY(0));
  expect(particle.getZ(1)).toBeLessThan(particle.getZ(0));
  fx.setStyle("dirt", 1);
  fx.emit(0, 0, 0, 17, 1, 0);
  expect(cloud.geometry.instanceCount).toBe(1);
  fx.update(0.5);
  expect(cloud.visible).toBe(false);
  fx.setStyle("dirt", 0);
  fx.emit(0, 0, 0, 2, 0, -1);
  expect(cloud.geometry.instanceCount).toBe(1);
  expect(velocity.getZ(0)).toBeGreaterThan(0);
  fx.dispose();
});

it("uses one pool for turf and sand fragments and leaves time for each fragment to settle", () => {
  const fx = kickback();
  const debris = fx.points.getObjectByName("hoof-fragments") as THREE.Mesh<THREE.InstancedBufferGeometry>;
  const geometry = debris.geometry;
  fx.setStyle("dirt", 0);
  fx.emit(0, 0, 0, 16, 1, 0, "turf");
  const transition = geometry.instanceCount;
  fx.emit(1, 0, 1, 16, 1, 0, "dirt");
  const velocity = geometry.getAttribute("velocity");
  const particle = geometry.getAttribute("particle");
  expect(transition).toBeGreaterThan(0);
  expect(geometry.instanceCount).toBeGreaterThan(transition);
  expect(geometry.getAttribute("aRoot").count).toBe(geometry.getAttribute("position").count);
  for (let i = 0; i < geometry.instanceCount; i++) {
    expect(velocity.getW(i)).toBeGreaterThan(2 * velocity.getY(i) / 9.81);
    expect(particle.getZ(i)).toBe(i < transition ? 1 : 0);
  }
  fx.update(1.1);
  expect(debris.visible).toBe(false);
  fx.dispose();
});
