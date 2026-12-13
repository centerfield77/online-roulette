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

it("shapes a second tier of branches without folding the bevel or changing the mesh budget", () => {
  // One face of the clipped row, with its two original bevel rings.
  const face = new THREE.PlaneGeometry(6, 1.6, 20, 3);
  const levels = [[1.6, 0.264], [1.55, 0.48], [1.37, 0.60], [0, 0.60]];
  const p = face.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [y, z] = levels[Math.floor(i / 21)];
    p.setXYZ(i, p.getX(i), y, z);
  }
  for (const variant of [0, 1]) {
    const crown = clippedHedge(face, variant);
    const q = crown.attributes.position;
    expect(crown.index!.count).toBe(face.index!.count);
    expect(q.count).toBe(p.count);
    // Order along and across the branches must survive the stagger.
    for (let i = 0; i < q.count; i++) {
      if (i % 21) expect(q.getX(i)).toBeGreaterThan(q.getX(i - 1));
      if (i >= 21) expect(q.getY(i)).toBeLessThan(q.getY(i - 21));
      expect(q.getZ(i)).toBeLessThan(0.75);
    }
    const middle = 2 * 21 + 10;
    expect(q.getY(middle)).toBeGreaterThan(0.55);
    expect(q.getY(middle)).toBeLessThan(1.15);
    expect(q.getX(middle)).not.toBeCloseTo(q.getX(middle - 21), 3);
  }
});
