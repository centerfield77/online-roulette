import * as THREE from "three";
import { COURSE_SECTIONS, DIRT_CHUTE, FINISH_S, raceSurfaceAt } from "../../../../utils/trackPath";
import { createTrackRibbon } from "../trackRibbon";

it("keeps the visible surface at hoof height through the 1200 m dirt start and restores both turf loops", () => {
  const turf = new THREE.MeshBasicMaterial();
  const dirt = new THREE.MeshBasicMaterial();
  const ribbons = COURSE_SECTIONS.flatMap(section => [false, true].map(verge => {
    const ribbon = createTrackRibbon(section, verge, () => -10);
    const material = verge || section.surface === "turf" ? turf : dirt;
    return { ...ribbon, mesh: new THREE.Mesh(ribbon.geometry, material) };
  }));
  const meshes = ribbons.map(r => r.mesh);
  const ray = new THREE.Raycaster();
  const top = (x: number, z: number) => {
    ray.ray.origin.set(x, 10, z);
    ray.ray.direction.set(0, -1, 0);
    return ray.intersectObjects(meshes, false)[0];
  };
  const start = FINISH_S - 1200;
  const crossings = [24, 90, 135].map(m => DIRT_CHUTE.pointAt(start + m));
  const original = crossings.map(p => top(p.x, p.z).point.y);
  for (const r of ribbons) r.setDirtStart(true);
  for (const distance of [0, 7, 24, 39, 68, 77.9, 78.1, 90, 114, 135, 148, 180, 198, 201]) {
    const s = start + distance;
    for (const lateral of [-10.7, 0, 10.7]) {
      const p = DIRT_CHUTE.pointAt(s, lateral);
      const hit = top(p.x, p.z);
      expect((hit.object as THREE.Mesh).material).toBe(raceSurfaceAt("dirt", DIRT_CHUTE, s) === "turf" ? turf : dirt);
      expect(Math.abs(hit.point.y - p.y)).toBeLessThan(0.002);
    }
  }
  for (const r of ribbons) r.setDirtStart(false);
  expect(crossings.map(p => top(p.x, p.z).point.y)).toEqual(original);
  for (const r of ribbons) r.geometry.dispose();
  turf.dispose();
  dirt.dispose();
});
