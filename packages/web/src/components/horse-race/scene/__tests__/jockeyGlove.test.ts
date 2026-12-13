import * as THREE from "three";
import { racingGlove } from "../jockeyGlove";

describe("手綱を握る手袋", () => {
  for (const side of [-1, 1] as const) {
    it(`${side < 0 ? "左" : "右"}手のひらが手綱の起点と手首を包み、親指が馬の首側を押さえる`, () => {
      const parts = racingGlove(side, true);
      const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      const hand = new THREE.Mesh(parts[0], material);
      const ray = new THREE.Raycaster();
      // The grip is the local origin and the wrist rotates around the
      // same point. Check both in the actual palm, not just its bounds.
      for (const centre of [new THREE.Vector3(), new THREE.Vector3(-0.064, 0.012, side * 0.004)]) {
        for (const axis of [1, -1]) {
          ray.set(centre, new THREE.Vector3(0, axis, 0));
          expect(ray.intersectObject(hand)[0].distance).toBeGreaterThan(0.014);
          ray.set(centre, new THREE.Vector3(0, 0, axis));
          expect(ray.intersectObject(hand)[0].distance).toBeGreaterThan(0.020);
        }
      }
      const bounds = parts.map(part => new THREE.Box3().setFromBufferAttribute(part.getAttribute("position") as THREE.BufferAttribute));
      // The fist must read from the rail as well as from head-on. The
      // little finger curls sooner, with its knuckle below the index.
      const [, index, middle, ring, pinky] = bounds;
      expect(index.max.y - pinky.max.y).toBeGreaterThan(0.012);
      expect(middle.max.x).toBeGreaterThan(index.max.x);
      expect(ring.max.x).toBeGreaterThan(pinky.max.x + 0.006);
      expect(pinky.max.x).toBeGreaterThan(bounds[0].max.x + 0.005);
      for (const digit of bounds.slice(1, 5)) {
        expect(digit.intersectsBox(bounds[0])).toBe(true);
        expect(digit.min.y).toBeLessThan(-0.015);
        expect(digit.max.y).toBeGreaterThan(0.025);
      }
      expect(bounds[5].getCenter(new THREE.Vector3()).z * side).toBeLessThan(-0.025);
      for (const part of parts) {
        expect(part.getAttribute("color").count).toEqual(part.getAttribute("position").count);
        part.dispose();
      }
      material.dispose();
    });
  }
});
