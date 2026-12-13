import * as THREE from "three";
import { racingGlove } from "../jockeyGlove";

describe("手綱を握る手袋", () => {
  for (const side of [-1, 1] as const) {
    it(`${side < 0 ? "左" : "右"}の留め具が手首から甲の両端まで浮かずに沿う`, () => {
      const parts = racingGlove(side, true);
      const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      const [hand, , , , , , cuff, tab] = parts.map(g => new THREE.Mesh(g, material));
      // Check both faces of the fastening across the rolled wrist. A
      // shared bounding box would also pass for an unsupported flap.
      for (const x of [-0.067, -0.058, -0.051, -0.041, -0.033]) {
        for (const z of [-0.014, 0, 0.014]) {
          const roll = 0.32 * THREE.MathUtils.smootherstep(x, -0.067, -0.011);
          const ray = new THREE.Raycaster(
            new THREE.Vector3(x, 0.1, z * side + 0.044 * side * Math.sin(roll)),
            new THREE.Vector3(0, -1, 0),
          );
          const surface = ray.intersectObjects([hand, cuff])[0].distance;
          const hits = ray.intersectObject(tab);
          expect(surface - hits[0].distance).toBeGreaterThan(0);
          expect(surface - hits[0].distance).toBeLessThan(0.006);
          expect(hits[hits.length - 1].distance).toBeGreaterThan(surface);
        }
      }
      parts.forEach(g => g.dispose());
      material.dispose();
    });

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
