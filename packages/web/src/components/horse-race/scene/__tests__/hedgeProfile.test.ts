import * as THREE from "three";
import { clippedHedge } from "../hedgeProfile";

it("keeps adjoining hedge sections and roots fixed while varying the upper foliage", () => {
  // A six-metre side sampled with the same section spacing as HedgeSegment.
  const side = new THREE.PlaneGeometry(6, 1.37, 20, 1).translate(0, 0.685, 0.6);
  const source = side.attributes.position;
  const crowns = [0, 1].map(i => clippedHedge(side, i));
  for (const crown of crowns) {
    const { position, normal, color } = crown.attributes;
    const crest: number[] = [];
    for (let i = 0; i < source.count; i++) {
      const point = new THREE.Vector3().fromBufferAttribute(source, i);
      if (point.y < 0.1 || Math.abs(point.x) === 3) {
        expect(new THREE.Vector3().fromBufferAttribute(position, i)).toEqual(point);
      } else {
        crest.push(position.getY(i));
      }
      expect(new THREE.Vector3().fromBufferAttribute(normal, i).length()).toBeCloseTo(1);
      expect(color.getY(i)).toBeGreaterThan(0);
    }
    expect(Math.max(...crest) - Math.min(...crest)).toBeGreaterThan(0.15);
  }
  expect(crowns[0].attributes.position.array).not.toEqual(crowns[1].attributes.position.array);
});
